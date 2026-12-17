import adapterNode from "@sveltejs/adapter-node";
import adapterStatic from "@sveltejs/adapter-static";
import { sveltePreprocess } from 'svelte-preprocess'
import { optimizeImports } from "carbon-preprocess-svelte";
import dotenv from "dotenv";
dotenv.config();

if (!process.env.APP_URL) throw new Error("APP_URL is not set, see .env.example");
const viewerPath = new URL(process.env.APP_URL).pathname.replace(/\/+$/, '');

/** @type {import('@sveltejs/kit').Config} */
const config = {
	preprocess: [
		sveltePreprocess({}),
		optimizeImports({})
	],
	kit: {
		adapter:
			process.env.npm_config_adapter === "static"
				? adapterStatic({
					strict: false,
					fallback: "index.html"
				})
				: adapterNode({
					out: "build",
					precompress: true,
					envPrefix: ""
				}),
		paths: {
			base: viewerPath
		}
	}
};

export default config;