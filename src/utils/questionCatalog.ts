import catalogUrl from "../data/questions.json?url";
import type { QuestionsDB } from "../types/exam";

let catalog: Promise<QuestionsDB> | undefined;

export function loadQuestionCatalog(): Promise<QuestionsDB> {
  if (!catalog) {
    catalog = fetch(catalogUrl)
      .then(response => {
        if (!response.ok) throw new Error("Could not load the question catalog");
        return response.json() as Promise<QuestionsDB>;
      })
      .catch(error => {
        catalog = undefined;
        throw error;
      });
  }
  return catalog;
}
