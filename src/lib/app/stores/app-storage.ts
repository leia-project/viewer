import { browser } from "$app/environment";

class AppStorage {
    values: Array<string>;

    constructor() {
        this.values = [];
    }

    register<T>(writable: any, path: string, init: T | undefined = undefined) {
        this.values.push(writable);

        if (init) {
            writable.set(this.getValue<T>(path, init));
        }

        this._subscribeToWritable(writable, path);
    }

    getValue<T>(path: string, init: T) {
        if (browser) {
            const stored = localStorage.getItem(path);
            if (stored) {
                try {
                    const value: T = JSON.parse(stored);
                    return value;
                } catch (error) {
                    console.error("Unable to parse local storage value");
                    return init;
                }
            }
        }

        return init;
    }

    _subscribeToWritable(writable: any, path: string) {
        writable.subscribe((value: unknown) => {
            if (browser) {
                const writeValue = JSON.stringify(value);
                localStorage.setItem(path, writeValue);
            }
        });
    }
}

export const appStorage = new AppStorage();
