import { useId, type Ref, type CSSProperties } from "react"
import "./CoachFox.css"

type FoxProps = {
    pose: "ready" | "listening" | "thinking" | "coaching" | "celebrating" | "resting" | "tracking" | "privacy" | "concerned"
    ref?: Ref<SVGSVGElement>
    pocket?: boolean
    gaze?: number
}

export default function CoachFox({ pose, ref, pocket = false, gaze = 0 }: FoxProps) {
    // The outgoing feedback and the live recorder can overlap during a retake.
    const id = useId()
    return (
        <svg ref={ref} className="coach-fox" data-pose={pose} data-pocket={pocket || undefined} viewBox={pocket ? "0 0 216 160" : "0 0 216 218"}
            style={pocket ? { "--fox-gaze": `${gaze}px` } as CSSProperties : undefined} aria-hidden="true">
            <defs>
                <linearGradient id={`${id}-fur`} x1="0.3" x2="0.65" y1="0" y2="1">
                    <stop stopColor="#ffa420" /><stop offset=".46" stopColor="#ff7614" /><stop offset="1" stopColor="#ec470a" />
                </linearGradient>
                <linearGradient id={`${id}-paw`} x1="0" x2=".95" y1=".5" y2=".5"><stop stopColor="#e84b08" /><stop offset=".75" stopColor="#ff8621" /></linearGradient>
                <linearGradient id={`${id}-cream`} x2="0.15" y2="1"><stop stopColor="#fffef3" /><stop offset="1" stopColor="#ffe4bd" /></linearGradient>
                <linearGradient id={`${id}-can`} x2="0.25" y2="1"><stop stopColor="#39497d" /><stop offset="1" stopColor="#161737" /></linearGradient>
                <g id={`${id}-ear`}>
                    <path d="M48 91C34 71 33 23 43 20C52 16 84 41 92 61Z" fill={`url(#${id}-fur)`} />
                    <path d="M53 74Q41 55 45 34Q54 30 77 57Z" fill="#bb3c1a" />
                    <path d="M51 53Q59 51 71 63L53 79L54 68L46 65L52 64L47 56L55 58Z" fill="#ffb871" />
                </g>
                <g id={`${id}-pad`}>
                    <rect x="20" y="71" width="28" height="55" rx="14" fill="#111734" />
                    <rect x="17" y="74" width="22" height="49" rx="11" fill={`url(#${id}-can)`} />
                    <rect x="12" y="80" width="15" height="36" rx="7.5" fill="#1e7b86" />
                    <path d="M16 91q0-5 4-6" fill="none" stroke="#8ed6d0" strokeWidth="3" strokeLinecap="round" />
                </g>
                <g id={`${id}-iris`}><ellipse rx="9.5" ry="13.8" fill="#1e1937" /><circle cx="-2.6" cy="-6.3" r="3.6" fill="#fff" /><circle cx="4" cy="4" r="1.7" fill="#9b8391" /></g>
                <path id={`${id}-dazzle`} d="M0-10Q1-1 8 0Q1 1 0 10Q-1 1-8 0Q-1-1 0-10Z" />
            </defs>
            <g className="fox-sparks">
                <use href={`#${id}-dazzle`} x="182" y="51" fill="#ff9300" />
                <use href={`#${id}-dazzle`} x="19" y="61" fill="#ffac08" />
                <use href={`#${id}-dazzle`} x="201" y="116" fill="#fe6a20" />
            </g>
            <g className="fox-notes" fill="#1e7b86">
                <path transform="translate(-10 -10)" d="M22 51V32L37 29V45Q37 51 31 51C23 51 25 42 33 43V35L26 36V52C26 57 16 59 16 54Q16 50 22 51Z" />
                <path transform="translate(19 -10)" d="M180 51V29Q182 29 185 32Q195 35 191 43Q188 38 184 38V52C184 60 171 62 171 56Q171 50 180 51Z" />
            </g>
            {pose === "celebrating" && (
                <g className="fox-confetti" fill="none" strokeWidth="7" strokeLinecap="round">
                    <path d="M25 42l-12-11M188 42l13-12M21 131l-10 5" stroke="#f86814" />
                    <path d="M69 21l-4-12M194 61l12-4M23 63l-12-4" stroke="#ffb400" />
                    <path d="M146 21l5-12M192 133l11 6" stroke="#09966d" />
                </g>
            )}
            <ellipse className="fox-shadow" cx="105" cy="202" rx="49" ry="6" fill="#bc4c1b" opacity=".18" />
            <g className="fox-jump">
                <g className="fox-tail">
                    <path d="M120 189C137 205 180 203 192 179Q203 160 193 136C186 152 165 136 151 156Q134 158 120 189Z" fill={`url(#${id}-fur)`} />
                    <path d="M163 149C173 144 188 149 193 136Q204 162 192 179L188 170L177 179L178 164L168 170L171 158Z" fill={`url(#${id}-cream)`} />
                </g>
                <g className="fox-breathe">
                    <path d="M81 160Q69 172 72 188L85 195L131 194L142 184Q141 160 131 149L121 126H86Z" fill={`url(#${id}-fur)`} />
                    <ellipse cx="106" cy="168" rx="24" ry="24" fill={`url(#${id}-cream)`} />
                    <g fill="#562438">
                        <rect className="fox-foot-l" x="70" y="183" width="31" height="19" rx="10" />
                        <rect className="fox-foot-r" x="111" y="183" width="31" height="19" rx="10" />
                    </g>
                    <g className="fox-leftpaw">
                        <path d="M87 145C73 139 60 146 48 164Q46 178 59 178Q78 175 87 145" fill={`url(#${id}-paw)`} />
                        <ellipse cx="54" cy="170" rx="12" ry="11" fill="#652838" transform="rotate(-32 54 170)" />
                        <path d="M48 166q-3 3-2 6" stroke="#a75448" strokeWidth="3" strokeLinecap="round" fill="none" />
                    </g>
                    <g className="fox-rightpaw">
                        <path d="M125 146C131 135 148 145 165 163Q166 177 153 178Q131 172 125 146" fill={`url(#${id}-paw)`} />
                        <ellipse cx="160" cy="170" rx="12" ry="11" fill="#652838" transform="rotate(32 160 170)" />
                        <path d="M166 166q3 3 2 6" stroke="#a75448" strokeWidth="3" strokeLinecap="round" fill="none" />
                    </g>
                    {/* Upper arms pivot with the paws, behind the scarf and cheeks. */}
                    <g fill="none" stroke={`url(#${id}-paw)`} strokeWidth="18" strokeLinecap="round">
                        <path className="fox-earpaw" d="M125 141Q170 174 189 112" />
                        <path className="fox-point" d="M125 141Q164 165 186 142" />
                        <path className="fox-thought" d="M126 141C159 156 143 174 116 142" />
                    </g>
                    <path d="M123 140L159 166L146 167L139 176L119 147Z" fill="#105a66" />
                    <path d="M77 130Q104 144 136 129L137 147L109 162Q106 164 101 162L75 147Z" fill="#1e7b86" />
                    <path d="M86 149L104 158Q106 159 109 157L124 150" fill="none" stroke="#8ed6d0" strokeWidth="2" strokeLinecap="round" />
                    <g className="fox-face">
                        <path d="M29 91C29-10 183-10 183 91" fill="none" stroke="#151b3d" strokeWidth="14" strokeLinecap="round" />
                        <path d="M29 87C29-15 183-15 183 87" fill="none" stroke="#495884" strokeWidth="6" strokeLinecap="round" />
                        <use href={`#${id}-ear`} className="fox-ear-l" />
                        <g transform="translate(212 0) scale(-1 1)"><use href={`#${id}-ear`} className="fox-ear-r" /></g>
                        <use href={`#${id}-pad`} transform="rotate(8 35 100)" />
                        <g transform="translate(212 0) scale(-1 1)"><use href={`#${id}-pad`} transform="rotate(8 35 100)" /></g>
                        <path d="M37 99C39 65 61 46 95 43Q91 37 86 35Q95 31 107 37Q106 31 99 27Q111 24 123 44C154 49 174 75 174 100L184 105L178 117Q159 150 106 150Q50 149 30 116L28 107Z" fill={`url(#${id}-fur)`} />
                        <path d="M106 113Q84 96 65 99Q47 100 39 92L40 104L24 107L35 115L29 117Q50 150 106 150Q161 150 183 117L177 115L188 107L172 104L173 92Q165 100 147 99Q128 96 106 113Z" fill={`url(#${id}-cream)`} />
                        <g fill="#ff9990">
                            <ellipse cx="59" cy="111" rx="10" ry="5.6" />
                            <ellipse cx="153" cy="111" rx="10" ry="5.6" />
                        </g>
                        <g className="fox-brows" stroke="#983912" fill="none" strokeWidth="4" strokeLinecap="round">
                            <path d={pose === "concerned"
                                ? "M61 76Q71 77 80 68M132 68Q141 77 151 76"
                                : "M62 75Q67 70 75 71M137 71Q145 70 150 75"} />
                        </g>
                        <g className="fox-open"><g className="fox-blink"><use href={`#${id}-iris`} x="77" y="93" /><use href={`#${id}-iris`} x="135" y="93" /></g></g>
                        <g className="fox-happy" stroke="#291729" strokeWidth="6" strokeLinecap="round" fill="none"><path d="M66 97Q75 81 86 96M126 96Q137 81 146 97" /></g>
                        <g className="fox-mouth">
                            <path d="M91 119Q106 124 121 119Q119 138 106 138T91 119Z" fill="#521933" />
                            <path d="M96 133Q103 124 116 133Q106 144 96 133Z" fill="#ff7280" />
                        </g>
                        <path d="M106 113Q102 124 89 119M106 113Q110 124 123 119" fill="none" stroke="#441d32" strokeWidth="3.3" strokeLinecap="round" />
                        <path d="M96 108C95 102 117 102 116 108Q106 122 96 108Z" fill="#261931" />
                        <g className="fox-listeninglines" stroke="#1e7b86" strokeWidth="5" strokeLinecap="round" fill="none">
                            <path d="M204 79Q215 89 211 105" /><path d="M213 66Q232 86 225 108" />
                        </g>
                    </g>
                    <g className="fox-earpaw">
                        <ellipse cx="187" cy="106" rx="14" ry="15" fill="#652838" />
                        <path d="M188 96Q194 98 195 103" fill="none" stroke="#a75448" strokeWidth="3.6" strokeLinecap="round" />
                    </g>
                    <g className="fox-point">
                        <path d="M177 139Q182 131 203 132Q213 138 201 143L196 144Q198 155 183 155Q174 151 177 139Z" fill="#652838" />
                        <path d="M186 137L200 136" fill="none" stroke="#a75448" strokeWidth="3" strokeLinecap="round" />
                    </g>
                    {pocket && (
                        <g className="fox-pocket-paws">
                            <g className="fox-pocket-left">
                                <path d="M62 145Q59 164 83 180" stroke={`url(#${id}-paw)`} strokeWidth="17" strokeLinecap="round" fill="none" />
                                <ellipse cx="62" cy="144" rx="17" ry="15" fill="#652838" />
                                <path d="M56 151l1-5m8 6 1-6" stroke="#391424" strokeWidth="2.4" strokeLinecap="round" />
                            </g>
                            <g className="fox-pocket-right">
                                <path d="M150 145Q153 164 129 180" stroke={`url(#${id}-paw)`} strokeWidth="17" strokeLinecap="round" fill="none" />
                                <ellipse cx="150" cy="144" rx="17" ry="15" fill="#652838" />
                                <path d="M144 151l1-5m8 6 1-6" stroke="#391424" strokeWidth="2.4" strokeLinecap="round" />
                            </g>
                        </g>
                    )}
                    <g className="fox-thought">
                        <path d="M105 132C99 129 97 120 107 121L121 129C136 139 121 158 110 149Q95 143 105 132Z" fill="#652838" />
                        <path d="M105 125L116 131" stroke="#a75448" strokeWidth="3" strokeLinecap="round" />
                    </g>
                </g>
            </g>
        </svg>
    )
}

