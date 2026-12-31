import { createContext } from "react"
import { getToken } from "../auth/auth"

type Action = "record" | "retake" | "check" | "comparisonReady" | "comparison" | "example"
    | "complete" | "completeLocal" | "completeGuided" | "completeGuidedLocal"
type PreparedToken = Promise<string | undefined>

// Send one completion even when both retake categories apply.
export function completedTake(local: boolean, guided: boolean): Action {
    if (guided) return local ? "completeGuidedLocal" : "completeGuided"
    return local ? "completeLocal" : "complete"
}

// Only a fixed action name goes on the wire. The server supplies the account and day.
export function createPracticeCounter() {
    let token: PreparedToken | undefined
    return async function count(action: Action, prepared?: PreparedToken) {
        try {
            // Share the recorder's token when possible. Playback alone needs only one lookup.
            token = prepared ?? token ?? getToken()
            const verification = await token
            if (!verification) {
                token = undefined
                return
            }
            const response = await fetch("/practice-activity", {
                method: "POST",
                headers: { "Content-Type": "application/json", RequestVerificationToken: verification },
                body: JSON.stringify({ action }),
            })
            if (!response.ok) token = undefined
        } catch {
            // Best effort only. Never queue events or interrupt a recording or playback.
            token = undefined
        }
    }
}

export const PracticeActivity = createContext<ReturnType<typeof createPracticeCounter> | null>(null)
