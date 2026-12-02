import { writable } from "svelte/store";

export const chatApiUrl = writable<string | undefined>(undefined);

/* Voorbeeldvragen voor een leeg gesprek, uit de config (`settings.examplePrompts` van de
   chat-tool). Ze gaan over de data van één installatie, daarom niet in de i18n-bestanden. */
export const chatExamplePrompts = writable<string[]>([]);

/* Telt op als de agent een dataset in de database heeft gezet (zie chat-session), zodat de
   lijst met AI-lagen hem erbij haalt (zie MapToolChat.svelte). */
export const datasetsChanged = writable(0);
