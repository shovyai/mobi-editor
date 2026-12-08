export interface RestoreChoice {
  currentAssets: number
  currentHasRecoveryCode: boolean
}

export interface RestoreChoiceState {
  targetCode: string
  choice: RestoreChoice | null
  switchWarningOpen: boolean
}

export type RestoreChoiceEvent
  = | { type: `needsChoice`, targetCode: string, choice: RestoreChoice }
    | { type: `requestSwitch` }
    | { type: `confirmSwitch` }
    | { type: `openRecoveryDialog` }
    | { type: `recoveryCodeSaved` }
    | { type: `reset` }

export type RestoreChoiceEffect = `openRecoveryDialog` | `switch` | null

export function shouldWarnBeforeSwitch(choice: RestoreChoice) {
  return choice.currentAssets > 0 && !choice.currentHasRecoveryCode
}

export function transitionRestoreChoice(
  state: RestoreChoiceState,
  event: RestoreChoiceEvent,
): { state: RestoreChoiceState, effect: RestoreChoiceEffect } {
  if (event.type === `needsChoice`) {
    return {
      state: {
        targetCode: event.targetCode,
        choice: event.choice,
        switchWarningOpen: false,
      },
      effect: null,
    }
  }
  if (event.type === `requestSwitch`) {
    if (!state.choice || !state.targetCode)
      return { state, effect: null }
    if (shouldWarnBeforeSwitch(state.choice)) {
      return {
        state: { ...state, switchWarningOpen: true },
        effect: null,
      }
    }
    return { state, effect: `switch` }
  }
  if (event.type === `confirmSwitch`)
    return { state, effect: state.choice && state.targetCode ? `switch` : null }
  if (event.type === `openRecoveryDialog`)
    return { state, effect: `openRecoveryDialog` }
  if (event.type === `recoveryCodeSaved`) {
    return {
      state: {
        ...state,
        choice: state.choice ? { ...state.choice, currentHasRecoveryCode: true } : null,
        switchWarningOpen: false,
      },
      effect: null,
    }
  }
  return {
    state: { targetCode: ``, choice: null, switchWarningOpen: false },
    effect: null,
  }
}
