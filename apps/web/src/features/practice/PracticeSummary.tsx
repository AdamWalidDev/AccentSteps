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

type Summary = Record<"windowDays" | "activeTesters" | "comparisonReadyPlayers" | typeof rows[number][1 | 2], number>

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

function ActivityTable() {
    const [data, setData] = useState<Summary | null>()
    useEffect(() => {
        const controller = new AbortController()
        const { signal } = controller
        async function load() {
            try {
                const response = await fetch("/admin/practice-activity", { cache: "no-store", signal })
                if (!response.ok) throw new Error()
                const summary = await response.json()
                const keys = ["windowDays", "activeTesters", "comparisonReadyPlayers",
                    ...rows.flatMap(([, total, testers]) => [total, testers])]
                if (keys.some(key => !Number.isSafeInteger(summary[key]) || summary[key] < 0)) throw new Error()
                if (summary.comparisonReadyPlayers > summary.comparisonReadyTesters ||
                    summary.comparisonReadyPlayers > summary.comparisonTesters) throw new Error()
                setData(summary)
            } catch {
                if (!signal.aborted) setData(null)
            }
        }
        void load()
        return () => controller.abort()
    }, [])

    return (
        <section className="practice-summary" aria-label="Practice analytics">
            {data === undefined && <p role="status">Loading practice counts…</p>}
            {data === null && <p role="alert">Couldn’t load practice counts. Reopen analytics to try again.</p>}
            {data && <Counts data={data} />}
        </section>
    )
}

function Counts({ data }: { data: Summary }) {
    const title = <h2>Last {data.windowDays} days (UTC)</h2>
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
