export { loadCharacters, localCatalogDir, resetCatalogCache } from './catalog';
export { getCharacter, listCharacters, requireCharacter, searchCharacters } from './lookup';
export { type BuildSystemPromptOptions, buildSystemPrompt } from './prompt';
export {
  buildCorpus,
  type CorpusEntry,
  cosineSimilarity,
  formatRetrievedFacts,
  lexicalScore,
  type ScoredEntry,
  selectTopEntries,
  tokenize,
} from './retrieval';
