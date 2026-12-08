let persistenceRequest: Promise<boolean> | undefined

/** Best effort: persistent browser storage still needs exported backups. */
export function requestDraftPersistence(): Promise<boolean> {
  if (!persistenceRequest) {
    persistenceRequest = (async () => {
      try {
        const storage = typeof navigator !== `undefined` ? navigator.storage : undefined
        if (!storage?.persist)
          return false
        if (await storage.persisted?.())
          return true
        return await storage.persist()
      }
      catch {
        return false
      }
    })()
  }
  return persistenceRequest
}
