import { useEffect, useState } from "react"
import "./PracticeSummary.css"

const rows = [
    ["Recording starts", "recordingStarts", "recordingTesters"],
    ["Retakes", "retakes", "retakingTesters"],
    ["Play both", "comparisonPlays", "comparisonTesters"],
    ["Example plays", "examplePlays", "exampleTesters"],
    ["Return sessions", "returningSessions", "returningTesters"],
] as const

type Summary = Record<"windowDays" | "activeTesters" | typeof rows[number][1 | 2], number>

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
                const keys = ["windowDays", "activeTesters", ...rows.flatMap(([, total, testers]) => [total, testers])]
                if (keys.some(key => !Number.isSafeInteger(summary[key]) || summary[key] < 0)) throw new Error()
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
            {title}
            <p>
                <strong>{data.activeTesters}</strong> active {data.activeTesters === 1 ? "tester" : "testers"}
                {" · "}<strong>{data.returningTesters}</strong> returned
            </p>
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
            <p>Recording starts include retakes and cancelled takes. Each extra day a tester records or
                plays an example or comparison counts as one return session.</p>
        </>
    )
}
