import { useEffect, useState } from "react"
import "./PracticeSummary.css"

const rows = [
    ["Recording starts", "recordingStarts", "recordingTesters"],
    ["Completed recordings", "completedRecordings", "completingTesters"],
    ["Retakes started", "retakes", "retakingTesters"],
    ["Local retakes", "localRetakes", "localRetakeTesters"],
    ["Pronunciation checks", "pronunciationChecks", "checkingTesters"],
    ["Guided retakes", "guidedRetakes", "guidedRetakeTesters"],
    ["Comparisons available", "comparisonsAvailable", "comparisonReadyTesters"],
    ["Play both", "comparisonPlays", "comparisonTesters"],
    ["Example plays", "examplePlays", "exampleTesters"],
    ["Return sessions", "returningSessions", "returningTesters"],
] as const

const betaKeys = ["windowDays", "activeTesters", "comparisonReadyPlayers",
    ...rows.flatMap(([, total, testers]) => [total, testers])] as const
const guestKeys = ["windowDays", "attempts", "completed", "todayAttempts", "dailyLimit", "remaining"] as const
type Summary = Record<typeof betaKeys[number], number>
type GuestSummary = Record<typeof guestKeys[number], number>

function validBeta(data: Summary) {
    return data.comparisonReadyPlayers <= data.comparisonReadyTesters &&
        data.comparisonReadyPlayers <= data.comparisonTesters
}

function validGuests(data: GuestSummary) {
    return data.windowDays > 0 && data.completed <= data.attempts && data.todayAttempts <= data.attempts &&
        data.remaining === Math.max(0, data.dailyLimit - data.todayAttempts)
}

export default function PracticeSummary() {
    const [open, setOpen] = useState(false)
    return (
        <>
            <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
                {open ? "Close analytics" : "Practice analytics"}
            </button>
            {open && <ActivityTable />}
        </>
    )
}

function useCounts<K extends string>(url: string, keys: readonly K[], valid: (counts: Record<K, number>) => boolean) {
    const [data, setData] = useState<Record<K, number> | null>()
    useEffect(() => {
        const controller = new AbortController()
        const { signal } = controller
        async function load() {
            try {
                const response = await fetch(url, { cache: "no-store", signal })
                if (!response.ok) throw new Error()
                const summary = await response.json()
                if (keys.some(key => !Number.isSafeInteger(summary[key]) || summary[key] < 0) || !valid(summary))
                    throw new Error()
                setData(summary)
            } catch {
                if (!signal.aborted) setData(null)
            }
        }
        void load()
        return () => controller.abort()
    }, [url, keys, valid])
    return data
}

function ActivityTable() {
    const data = useCounts("/admin/practice-activity", betaKeys, validBeta)
    const guests = useCounts("/admin/guest-trials", guestKeys, validGuests)

    return (
        <section className="practice-summary" aria-label="Practice analytics">
            <section className="guest-counts" aria-label="Guest trials">
                <h2>Guest trials</h2>
                {guests === undefined && <p role="status">Loading guest counts…</p>}
                {guests === null && <p role="status">Couldn’t load guest counts. Reopen analytics to try again.</p>}
                {guests && <GuestCounts data={guests} />}
            </section>
            {data === undefined && <p role="status">Loading practice counts…</p>}
            {data === null && <p role="alert">Couldn’t load practice counts. Reopen analytics to try again.</p>}
            {data && <Counts data={data} />}
        </section>
    )
}

function GuestCounts({ data }: { data: GuestSummary }) {
    return (
        <>
            <div className="guest-totals">
                <div>
                    <b>Last {data.windowDays} days (UTC)</b>
                    <p><strong>{data.attempts.toLocaleString()}</strong> {data.attempts === 1 ? "check" : "checks"} accepted
                        {" · "}<strong>{data.completed.toLocaleString()}</strong> with feedback</p>
                </div>
                <div>
                    <b>Today’s guest allowance (UTC)</b>
                    <p>{data.todayAttempts.toLocaleString()} of {data.dailyLimit.toLocaleString()} used
                        {" · "}<strong>{data.remaining.toLocaleString()} remaining</strong></p>
                </div>
            </div>
            <p>Each accepted check uses one slot, even if Azure returns no feedback.
                Only totals are shown here. Local recordings don’t count.</p>
        </>
    )
}

function Counts({ data }: { data: Summary }) {
    const title = <h2>Beta practice · Last {data.windowDays} days (UTC)</h2>
    if (!data.activeTesters) return <>{title}<p>No beta practice yet in this period.</p></>

    return (
        <>
            <div className="practice-overview">
                {title}
                <p>
                    <strong>{data.activeTesters}</strong> active {data.activeTesters === 1 ? "tester" : "testers"}
                    {" · "}<strong>{data.returningTesters}</strong> returned
                </p>
                {data.comparisonReadyTesters > 0 && (
                    <p className="comparison-uptake">
                        <strong>{data.comparisonReadyPlayers} of {data.comparisonReadyTesters}</strong>
                        {data.comparisonReadyTesters === 1 ? " tester" : " testers"} with a comparison available
                        used <b>Play both</b>.
                    </p>
                )}
                <p>Each tester counts once per row. A completed retake can be both local and guided.</p>
            </div>
            <table aria-label="Beta practice counts">
                <thead>
                    <tr><th scope="col">Activity</th><th scope="col">Total</th><th scope="col">Testers</th></tr>
                </thead>
                <tbody>
                    {rows.map(([label, total, testers]) => (
                        <tr key={total}>
                            <th scope="row">{label}</th>
                            <td>{data[total].toLocaleString()}</td>
                            <td>{data[testers].toLocaleString()}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
            <details>
                <summary>How we count practice</summary>
                <p>Starts include cancelled takes. A recording counts as completed when the learner stops it
                    and gets audio back.</p>
                <p>A local retake replaces an unchecked take. A guided retake uses a focus word.
                    Both count only when completed.</p>
                <p>Each check the server accepts counts, even when it returns no score.</p>
                <p>A comparison counts once per assessed take when Play both becomes available.
                    Each playback counts separately. The highlighted count includes testers who did both
                    during this period, even on different days.</p>
                <p>Each additional day of activity in this period counts as one return session.
                    Counts can be incomplete when a device is offline.</p>
            </details>
        </>
    )
}
