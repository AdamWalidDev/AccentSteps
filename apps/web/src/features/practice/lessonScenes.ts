type Brush = CanvasRenderingContext2D
export type Scene = (ctx: Brush, seconds: number) => void

// Each effect is positioned on a specific painting. New artwork stays still
// until it has matching coordinates, even if the lesson order changes.
export function sceneFor(image: string): Scene | undefined {
    switch (image) {
        case "rainy_day.jpg": return rainyDay
        case "mountain_hike.jpg": return mountainHike
        case "city_at_night.jpg": return cityAtNight
        case "ordering_coffee.jpg": return orderingCoffee
        case "making_an_appointment.jpg": return makingAnAppointment
        case "work_update.jpg": return workUpdate
    }
}

const turn = Math.PI * 2

function line(ctx: Brush, x: number, y: number, dx: number, dy: number, width: number, color: string, alpha: number) {
    ctx.strokeStyle = color
    ctx.globalAlpha = alpha
    ctx.lineWidth = width
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + dx, y + dy)
    ctx.stroke()
}

function glow(ctx: Brush, x: number, y: number, radius: number, alpha: number) {
    const light = ctx.createRadialGradient(x, y, 0, x, y, radius)
    light.addColorStop(0, "#fffad1")
    light.addColorStop(.24, "#ffc65eaa")
    light.addColorStop(1, "#ff9b3100")
    ctx.fillStyle = light
    ctx.globalAlpha = alpha
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2)
}

// Broken streaks of light follow the wet cobbles or the river under the bridge.
function reflection(ctx: Brush, t: number, x: number, y: number, spread: number, color: string) {
    for (let i = 0; i < 16; i++) {
        const phase = i * 2.4 + x
        const wave = .5 + .5 * Math.sin(phase + t * (2 + i % 4 * .55))
        const left = x + spread * Math.cos(phase) + 10 * Math.sin(phase + t * 1.8)
        const top = y + (705 - y) * i / 16 + 2 * Math.cos(phase + t * 2.7)
        line(ctx, left, top, 5 + wave * (10 + i), .7, 2 + i * .2,
            wave > .94 ? "#fff6cb" : color, .8 * wave ** 2)
    }
}

// Mix fine distant rain, closer streaks, and occasional drops in front of the umbrella.
const rain = Array.from({ length: 120 }, (_, i) => {
    const depth = i < 62 ? 0 : i < 106 ? 1 : 2
    const scale = 1 + .23 * Math.sin(i * 83)
    return {
        speed: [920, 1480, 2290][depth] * scale,
        length: [23, 44, 74][depth] * scale,
        width: [2, 3.2, 4.7][depth] * scale,
        opacity: [.4, .55, .66][depth] * scale,
        foreground: depth === 2,
    }
})

function splash(ctx: Brush, x: number, y: number, age: number, onStreet: boolean) {
    if (age < 0 || age > .8) return
    if (onStreet) {
        const radius = 72 * Math.sqrt(age)
        ctx.globalAlpha = .86 * (1 - age / .8) ** 2
        ctx.strokeStyle = "#fffae5"
        ctx.lineWidth = 3.5
        ctx.beginPath()
        ctx.ellipse(x, y, radius, radius * .15, 0, 0, turn)
        ctx.ellipse(x, y, radius * .58, radius * .09, 0, .3, 5)
        ctx.stroke()
    }
    const jump = age / .24
    if (jump >= 1) return
    for (const direction of [-1, 0, 1]) {
        const height = direction === 0 ? 22 : 14
        line(ctx, x + direction * 24 * jump, y - 4 * height * jump * (1 - jump),
            -direction * 3, 4, 3.6, "#fffefa", 1 - jump)
    }
}

const puddles = [[1175, 664], [1358, 638], [1281, 600], [1436, 598], [1468, 526],
    [1537, 644], [1570, 574], [1650, 653], [1764, 645], [1821, 591], [1930, 636]]
const canopy = [[1584, 330], [1635, 276], [1677, 252], [1723, 245], [1785, 253], [1820, 273]]
const rim = [[1561, 378], [1642, 383], [1846, 296], [1786, 335]]

function rainyDay(ctx: Brush, t: number) {
    glow(ctx, 1512, 169, 122, .63 + .12 * Math.sin(t * 1.4))
    glow(ctx, 2059, 338, 154, .32 + .08 * Math.cos(t))
    reflection(ctx, t, 1508, 479, 18, "#ffa542")
    reflection(ctx, t, 1553, 491, 19, "#ffd279")
    reflection(ctx, t, 1915, 543, 35, "#ffaf48")
    reflection(ctx, t, 1340, 558, 62, "#cce8fd")

    const wind = .34 + .028 * Math.sin(t * .84) + .014 * Math.cos(t * 2)
    rain.forEach((drop, i) => {
        const distance = t * drop.speed + i * 317
        const cycle = 724 + 2 * drop.length
        const y = distance % cycle - drop.length
        const x = 570 + (i * 593 + Math.floor(distance / cycle) * 641) % 1660 + (724 - y) * wind
        if (x > 2172 || y < 0) return
        // Hide distant streaks behind the canopy and coat.
        if (!drop.foreground && x > 1560 && x < 1846 && y > 245 + .0045 * (x - 1720) ** 2) return
        const color = x < 1300 && y < 455 ? "#729cad" : "#f1faff"
        line(ctx, x, y, wind * drop.length, -drop.length, drop.width, color, drop.opacity)
    })

    puddles.forEach(([x, y], i) => {
        const age = (t + i * .51) % (1.45 + i % 4 * .29) - .15
        if (age < 0) line(ctx, x - age * 680, y + age * 2000, 14, -42, 3.2, "#fffefa", .8)
        else splash(ctx, x, y, age, true)
    })
    canopy.forEach(([x, y], i) => splash(ctx, x, y, (t + i * .48) % (1.15 + i * .16), false))
    rim.forEach(([x, y], i) => {
        const age = (t + i * .87) % (1.54 + i * .2)
        if (age < .4) line(ctx, x, y, 0, 1 + age * 22, 3.7, "#fffefa", .68)
        else if (age < .69) {
            const fall = age - .4
            line(ctx, x - 26 * fall, y + 2270 * fall ** 2, 0, -6 - fall * 32, 4, "#fffefa", .86)
        }
    })
}

// A few wing beats followed by a longer glide. The far bird is smaller and
// flies slightly higher, with its own rhythm.
function bird(ctx: Brush, x: number, y: number, size: number, phase: number, alpha: number) {
    const beat = Math.sin(phase * 9) * Math.max(0, Math.cos(phase * 1.6))
    const tip = size * (.29 + .75 * beat)
    ctx.globalAlpha = alpha
    ctx.fillStyle = "#163b4b"
    ctx.beginPath()
    ctx.moveTo(x - size, y - tip)
    ctx.quadraticCurveTo(x - size * .5, y - tip - 6, x, y)
    ctx.quadraticCurveTo(x + size * .45, y - tip - 6, x + size, y - tip)
    ctx.quadraticCurveTo(x + size * .32, y - tip + 4, x, y + 6)
    ctx.quadraticCurveTo(x - size * .45, y - tip + 3, x - size, y - tip)
    ctx.fill()
}

function mountainHike(ctx: Brush, t: number) {
    const sunlight = .5 + .5 * Math.sin(t * .95)
    glow(ctx, 1399, 306, 268, .18 + .4 * sunlight)

    // Light breaks through the gap below the painted cloud bank.
    const rays = ctx.createLinearGradient(1399, 332, 1490, 582)
    rays.addColorStop(0, "#fff5bc")
    rays.addColorStop(1, "#ffca6800")
    ctx.fillStyle = rays
    for (let i = 0; i < 4; i++) {
        const x = 1370 + 26 * i
        const offset = (i - 1) * 148 + 27 * Math.sin(t * .58)
        ctx.globalAlpha = (.12 + .22 * sunlight) * (1 - i * .12)
        ctx.beginPath()
        ctx.moveTo(x, 336)
        ctx.lineTo(x + offset, 616)
        ctx.lineTo(x + offset + 55, 616)
        ctx.lineTo(x + 13, 332)
        ctx.fill()
    }

    const flight = (t / 14 + .26) % 1
    const fade = Math.min(1, flight * 7, (1 - flight) * 7)
    const x = 1180 + flight * 830
    const y = 174 - 68 * Math.sin(flight * Math.PI) + 15 * Math.sin(t * 1.2)
    bird(ctx, x, y, 30, t, fade)
    bird(ctx, x - 85, y + 48 + 11 * Math.sin(t), 24, t * 1.14 + 2, fade * .88)
    bird(ctx, x + 80, y - 39 + 14 * Math.cos(t), 18, t * 1.2 + 5, fade * .76)

    // Grasses bend together in the breeze beside the trail.
    ctx.globalAlpha = .85
    for (let i = 0; i < 40; i++) {
        const x = 1758 + (i * 87) % 253
        const y = 503 - (x - 1758) * .28 + i % 5 * 5
        const lean = 22 + 15 * Math.sin(3 * t + x * .02) + 6 * Math.sin(5 * t + i)
        ctx.strokeStyle = i % 3 ? "#ffdb7c" : "#a77032"
        ctx.lineWidth = 2.6
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.quadraticCurveTo(x + 6, y - 16, x + lean, y - 21 - i % 6 * 3)
        ctx.stroke()
    }
}

const stars = [[1559, 114], [1604, 87], [1771, 42], [1503, 193], [1576, 167], [1874, 48], [2117, 127]]
const windows = [[1379, 398], [1504, 386], [1518, 419], [1572, 301], [1578, 327],
    [1596, 364], [1673, 379], [1715, 354], [1770, 257], [1788, 313], [1796, 244],
    [1876, 331], [1895, 407], [1959, 169], [1970, 202], [2004, 269], [2039, 375], [2150, 253]]
const lamps = [[1504, 475], [1558, 455], [1648, 439], [1812, 412], [2106, 371]]
const headlights = [[2023, 515], [2089, 517], [1873, 502], [1913, 502], [1742, 495], [1621, 494]]

function cityAtNight(ctx: Brush, t: number) {
    stars.forEach(([x, y], i) => {
        const twinkle = (.5 + .5 * Math.cos(t * 2.2 + i * 2.4)) ** 4
        const size = 3 + twinkle * 11
        glow(ctx, x, y, size * 2.4, twinkle * .86)
        line(ctx, x - size, y, 2 * size, 0, 3, "#ffefc1", twinkle)
        line(ctx, x, y - size, 0, 2 * size, 3, "#ffefc1", twinkle)
    })
    windows.forEach(([x, y], i) => {
        const light = .5 + .5 * Math.sin(i * 13 + t * (1.1 + (i % 5) * .22))
        glow(ctx, x, y, 24, light * .85)
        line(ctx, x, y - 3, 0, 7, 5, "#fff6b8", light)
    })
    lamps.forEach(([x, y], i) => glow(ctx, x, y, 30 + i * 20, .52 + .16 * Math.sin(t * 1.7 + i)))
    headlights.forEach(([x, y], i) => glow(ctx, x, y, 48 - i * 5, .56 + .4 * Math.sin(t * 2 + i * .7)))

    reflection(ctx, t, 1130, 602, 33, "#ffeec2")
    reflection(ctx, t, 1324, 602, 44, "#ff713e")
    reflection(ctx, t, 1418, 608, 54, "#ff913d")
    reflection(ctx, t, 1555, 613, 29, "#ffb840")
    reflection(ctx, t, 1676, 611, 31, "#ffdc8c")
}

function orderingCoffee(ctx: Brush, t: number) {
    // Thin curls drift from the cup and dissolve below the pendant light.
    for (let i = 0; i < 3; i++) {
        const rise = (t / 4 + i / 3) % 1
        const x = 1656 + i * 58 + 12 * Math.sin(t * 2 + i)
        const y = 355 - rise * 124
        ctx.globalAlpha = .48 * Math.sin(rise * Math.PI)
        ctx.strokeStyle = "#fff8de"
        ctx.lineWidth = 6 + 6 * rise
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.bezierCurveTo(x + 33, y - 25, x - 27, y - 48, x, y - 82)
        ctx.stroke()
    }
    glow(ctx, 1702, 134, 129, .35 + .07 * Math.cos(t * 2))
}

function makingAnAppointment(ctx: Brush, t: number) {
    // Sunlight on the river behind the phone.
    for (let i = 0; i < 12; i++) {
        const wave = .5 + .5 * Math.sin(t * 2 + i * 4)
        const x = 1325 + i * 37 % 80
        const y = 286 + i * 6
        line(ctx, x + wave * 10, y, 7 + wave * 15, 0, 3, "#fffbd7", wave * .9)
    }
    glow(ctx, 1460, 305, 96, .29 + .19 * Math.sin(t * 1.3))
}

const officeWindows = [[985, 281], [1023, 322], [1137, 286], [1191, 237],
    [1297, 219], [1360, 303], [1428, 346], [1456, 397]]

function workUpdate(ctx: Brush, t: number) {
    glow(ctx, 1417, 199, 157, .38 + .12 * Math.sin(t * 1.1))
    officeWindows.forEach(([x, y], i) => {
        const light = (.5 + .5 * Math.sin(t * 1.6 + i * 4)) ** 3
        glow(ctx, x, y, 30, light * .85)
        line(ctx, x, y, 0, 7, 5, "#ffedbb", light)
    })
}
