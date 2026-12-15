import { LayerConfigGroup } from "../../layer-config-group";
import { LayerConfig } from "../../layer-config";
import type { LibraryConnector } from "../library-connector";
import { LibraryConnectorData } from "../library-connector-data";
import { get } from "svelte/store";
import type { GeoNetworkConnectorSettings } from "./geonetwork-connector-settings";
import { fetchCapabilitiesLayers } from "$lib/components/tools/MapToolLayerLibrary/CustomLayers/capabilities";


type GeoNetworkRecord = {
    uuid: string;
    title: string;
    abstract?: string;
    lineage?: string;
    imageUrl?: string;
    dateCreated: string;
    dateRevision: string;
    topics: Array<{ key: string, label: string }>;
    settingsList: Array<any>;
};

/**
 * Connector for GeoNetwork 4 catalogues, using the Elasticsearch based search API
 * (`POST {url}/srv/api/search/records/_search`). The legacy GeoNetwork 3 `/srv/dut/q`
 * endpoint no longer exists in GeoNetwork 4.
 */
export class GeoNetworkConnector implements LibraryConnector {
    public readonly label = "GeoNetwork";
    private data: LibraryConnectorData = new LibraryConnectorData();
    private readonly debug = false;
    private readonly settings: GeoNetworkConnectorSettings;
    private readonly endpointSearch = "/srv/api/search/records/_search";
    private readonly linkFormat = "/srv/dut/catalog.search#/metadata/{uuid}?tab=general";
    private readonly parentId = "dataportal";
    private readonly pageSize = 500;
    private readonly sourceFields = [
        "uuid",
        "resourceTitleObject",
        "resourceAbstractObject",
        "lineageObject",
        "link",
        "overview",
        "cl_topic",
        "publicationDateForResource",
        "creationDateForResource",
        "revisionDateForResource"
    ];

    constructor(settings: GeoNetworkConnectorSettings = {
        url: "",
    }) {
        this.settings = settings;
    }

    private get baseUrl(): string {
        return this.settings.url.replace(/\/+$/, "");
    }

    public async getData(): Promise<LibraryConnectorData> {
        if (!(this.data.groups.length > 0 || this.data.layerConfigs.length > 0)) {
            const records = (await this.getAllRecords())
                .map((hit) => this.parseRecord(hit?._source))
                .filter((record): record is GeoNetworkRecord => record !== undefined && record.settingsList.length > 0);

            const groups = this.getTopicGroups(records);
            const { configs, subgroups } = await this.recordsToLayerConfigs(records);
            this.data = new LibraryConnectorData([...groups, ...subgroups], configs);
        }

        return this.data;
    }

    /**
     * Requests all (public) metadata records that expose a WMS link, page by page.
     * @returns The raw Elasticsearch hits
     */
    private async getAllRecords(): Promise<Array<any>> {
        const hits = new Array<any>();
        const maxPages = 100; // safety guard against an API that ignores paging

        for (let page = 0; page < maxPages; page++) {
            const result = await this.search({
                from: page * this.pageSize,
                size: this.pageSize,
                track_total_hits: true,
                query: {
                    bool: {
                        filter: [
                            { term: { isTemplate: "n" } },
                            { prefix: { linkProtocol: "OGC:WMS" } }
                        ]
                    }
                },
                sort: [
                    { "resourceTitleObject.default.keyword": "asc" },
                    { uuid: "asc" }
                ],
                _source: { includes: this.sourceFields }
            });

            const pageHits = result?.hits?.hits;
            if (!Array.isArray(pageHits)) {
                throw new Error("GeoNetwork Connector: unexpected search response");
            }
            hits.push(...pageHits);

            const total = result.hits.total?.value ?? result.hits.total;
            if (pageHits.length < this.pageSize || (typeof total === "number" && hits.length >= total)) break;
        }

        return hits;
    }

    private parseRecord(source: any): GeoNetworkRecord | undefined {
        if (!source?.uuid) return undefined;

        const topics = this.toArray(source.cl_topic)
            .filter((topic: any) => topic?.key)
            .map((topic: any) => ({
                key: String(topic.key),
                label: this.normalizeWhitespace(this.localized(topic)) || String(topic.key)
            }));

        return {
            uuid: String(source.uuid),
            title: this.localized(source.resourceTitleObject) ?? String(source.uuid),
            abstract: this.localized(source.resourceAbstractObject),
            lineage: this.localized(source.lineageObject),
            imageUrl: this.getImageUrl(source.overview),
            dateCreated: this.toArray(source.publicationDateForResource)[0] ?? this.toArray(source.creationDateForResource)[0] ?? "",
            dateRevision: this.toArray(source.revisionDateForResource)[0] ?? "",
            topics,
            settingsList: this.getSettings(source.link)
        };
    }

    /**
     * Builds the group tree: a "Dataportal" root with one child group per ISO topic
     * category that contains at least one layer, ordered by number of records.
     */
    private getTopicGroups(records: Array<GeoNetworkRecord>): Array<LayerConfigGroup> {
        const groups = new Array<LayerConfigGroup>();

        const dataportalGroup = new LayerConfigGroup(this.parentId, "Dataportal", undefined);
        dataportalGroup.connector = {
            type: this.label,
            url: this.settings.url 
        }
        groups.push(dataportalGroup);

        const topics = new Map<string, { label: string, count: number }>();
        for (const record of records) {
            for (const topic of record.topics) {
                const entry = topics.get(topic.key);
                if (entry) {
                    entry.count++;
                } else {
                    topics.set(topic.key, { label: topic.label, count: 1 });
                }
            }
        }

        const sorted = Array.from(topics.entries()).sort((a, b) => b[1].count - a[1].count);
        for (const [key, { label }] of sorted) {
            groups.push(new LayerConfigGroup(key, label, this.parentId));
        }

        if (this.debug) {
            for (let i = 0; i < groups.length; i++) {
                console.log(this.debugGroups(groups[i]));
            }
        }

        return groups;
    }

    private async recordsToLayerConfigs(records: Array<GeoNetworkRecord>): Promise<{ configs: Array<LayerConfig>, subgroups: Array<LayerConfigGroup> }> {
        const configs = new Array<LayerConfig>();
        const subgroups = new Array<LayerConfigGroup>();

        // Collect all WMS endpoints first, so capabilities are fetched once per unique endpoint.
        const urls: Array<string> = [];
        for (const record of records) {
            for (const s of record.settingsList) urls.push(s.url);
        }
        const titleMap = await this.getWmsTitleMap(urls);

        for (const record of records) {
            // A record is listed under each of its topic categories, as with the former per-topic queries.
            for (const topic of record.topics) {
                const { configs: recordConfigs, subgroups: recordSubgroups } = this.recordToLayerConfigs(record, topic.key, titleMap);
                configs.push(...recordConfigs);
                subgroups.push(...recordSubgroups);
            }
        }

        if(this.debug) {
            for(let i = 0; i < configs.length; i++) {
               console.log(configs[i]);
            }
        }

        return { configs, subgroups };
    }

    private recordToLayerConfigs(record: GeoNetworkRecord, groupId: string, titleMap: Map<string, string>): { configs: Array<LayerConfig>, subgroups: Array<LayerConfigGroup> } {
        const configs = new Array<LayerConfig>();
        const subgroups = new Array<LayerConfigGroup>();
        const multipleLayers = record.settingsList.length > 1;

        // Records exposing multiple WMS layers are nested under a subgroup named
        // after the record, so the near-identical child layers are easier to tell apart.
        // The subgroup id includes the topic, since a record can be listed under several topics.
        const childGroupId = multipleLayers ? `${groupId}__${record.uuid}` : groupId;
        if (multipleLayers) {
            subgroups.push(new LayerConfigGroup(childGroupId, record.title, groupId));
        }

        for (const layerSettings of record.settingsList) {
            const wmsTitle = titleMap.get(`${layerSettings.url}::${layerSettings.featureName}`) ?? layerSettings.featureName;
            configs.push(new LayerConfig({
                id: multipleLayers ? `${record.uuid}__${layerSettings.featureName}` : record.uuid,
                type: "wms",
                title: multipleLayers ? wmsTitle : record.title,
                description: record.abstract,
                groupId: childGroupId,
                imageUrl: record.imageUrl,
                attribution: record.lineage,
                isBackground: false,
                legendUrl: undefined,
                defaultAddToManager: false,
                defaultOn: false,
                metadata: undefined,
                metadataUrl: '',
                metadataLink: this.baseUrl + this.linkFormat.replace('{uuid}', encodeURIComponent(record.uuid)),
                dateCreated: record.dateCreated,
                dateRevision: record.dateRevision,
                settings: layerSettings,
                cameraPosition: undefined,
                tags: undefined
            }));
        }

        return { configs, subgroups };
    }

    /**
     * Fetches WMS GetCapabilities once per unique endpoint (deduplicated and cached by
     * the capabilities helper) and builds a lookup of `${url}::${featureName}` to the
     * human-readable layer title. Endpoints are fetched in parallel.
     */
    private async getWmsTitleMap(urls: Array<string>): Promise<Map<string, string>> {
        const titleMap = new Map<string, string>();
        const uniqueUrls = Array.from(new Set(urls));
        await Promise.all(uniqueUrls.map(async (url) => {
            try {
                const capabilitiesLayers = await fetchCapabilitiesLayers(url, "wms");
                for (const layer of capabilitiesLayers) {
                    titleMap.set(`${url}::${layer.id}`, layer.text);
                }
            } catch (error) {
                console.error(error);
            }
        }));
        return titleMap;
    }

    private getValueFromMetadata(key: string, metadata: Array<{ key: string, value: any}>) : string | undefined {
        const result = metadata.find(m => m.key === key);
        return result ? result.value : undefined;
    }

    /** Returns the first overview (thumbnail) url of a record */
    private getImageUrl(overview: any): string | undefined {
        const first = this.toArray(overview).find((o: any) => typeof o?.url === "string" && o.url.length > 0);
        return first?.url;
    }

    /** Converts the record's OGC:WMS online resources into WMS layer settings */
    private getSettings(link: any): Array<any> {
        const wmslinks: Array<any> = [];
        for (const l of this.toArray(link)) {
            const protocol = typeof l?.protocol === "string" ? l.protocol : "";
            if (!protocol.includes('OGC:WMS')) continue;

            const url = this.localized(l.urlObject) ?? (typeof l.url === "string" ? l.url : undefined);
            const featureName = this.localized(l.nameObject) ?? (typeof l.name === "string" ? l.name : undefined);
            if (!url || !featureName) continue;

            wmslinks.push({
                url: url.split('?')[0],
                type: 'wms',
                featureName: featureName.trim(),
                contenttype: 'image/png'
            });
        }
        return wmslinks;
    }

    /** Returns the default-language value of a GeoNetwork multilingual object (`{ default, lang... }`) */
    private localized(value: any): string | undefined {
        if (typeof value === "string") return value;
        const text = value?.default;
        return typeof text === "string" && text.length > 0 ? text : undefined;
    }

    private normalizeWhitespace(value: string | undefined): string {
        return (value ?? "").replace(/\s+/g, " ").trim();
    }

    private toArray(value: any): Array<any> {
        if (value === undefined || value === null) return [];
        return Array.isArray(value) ? value : [value];
    }

    /**
     * Executes a search on the GeoNetwork 4 Elasticsearch API
     * @param body Elasticsearch query body
     * @returns parsed json search response
     */
    private async search(body: object): Promise<any> {
        const response = await fetch(`${this.baseUrl}${this.endpointSearch}`, {
            method: "POST",
            headers: {
                "Accept": "application/json",
                "Content-Type": "application/json"
            },
            body: JSON.stringify(body)
        });
        if (!response.ok) {
            throw new Error(`GeoNetwork Connector: search request failed (${response.status} ${response.statusText})`);
        }
        return await response.json();
    }

    /** Create debug line to show group structure */
    private debugGroups(group: LayerConfigGroup, depth = 0, logString: string = ""): string {
        logString += `\n${"   ".repeat(depth)}${group.title}`
        const childs = get(group.childGroups);
        for (let i = 0; i < childs.length; i++) {
            logString = this.debugGroups(childs[i], depth + 1, logString);
        }

        return logString;
    }


    // /**
    //  * Get a group from the list of groups obtained with .getAllGroups() 
    //  * @returns LayerGroup with all child groups available
    //  */
    // private getGroup(group: string, groups: Array<LayerConfigGroup>): LayerConfigGroup {
    //     for (let i = 0; i < groups.length; i++) {
    //         if (group === groups[i].id) return groups[i];
    //         let childGroups = get(groups[i].childGroups);
    //         if (childGroups && childGroups.length > 0) {  
    //             let res = this.getGroup(group, childGroups);
    //             if (res) return res;
    //         }
    //     }
    // }

    // /**
    //  * Requests a list of layers that belong to a specific group including its child groups 
    //  * @returns List of LayerConfigs parsed from CKAN packages
    //  */
    // private async recursiveGetAllUniqueLayersFromGroup(group: LayerConfigGroup, layerConfigs: Array<LayerConfig>, extraConfigs: Array<LayerConfig>): Promise<Array<LayerConfig>>  {
    //     let configs = await this.getLayerConfigs(group.id, 'groups');
    //     extraConfigs.push(...this.filterDuplicates(configs, layerConfigs));
       
    //     let childGroups = get(group.childGroups);
    //     if (childGroups && childGroups.length > 0) {
    //         for (let x = 0; x < childGroups.length; x++) {
    //             let childConfigs = await this.recursiveGetAllUniqueLayersFromGroup(childGroups[x], layerConfigs, new Array<LayerConfig>());
    //             extraConfigs.push(...childConfigs); 
    //         }
    //     }
    //     return extraConfigs;
    // }

    /**
     * Filter out duplicate layers from a list of layers compared to a list of existing layers
     * @returns List of unique LayerConfigs without duplicates compared to the existing list
     */
    private filterDuplicates(newConfigs: Array<LayerConfig>, layerConfigs: Array<LayerConfig>): Array<LayerConfig> {
        const filtered = new Array<LayerConfig>();
        const existing = layerConfigs.map((l) => l.id);
        for (let i = 0; i < newConfigs.length; i++) {
            if (!existing.includes(newConfigs[i].id)) {
                filtered.push(newConfigs[i]);
            }
        }
        return filtered;
    }

}