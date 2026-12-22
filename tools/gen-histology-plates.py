#!/usr/bin/env python3
"""Generate the 12 offline schematic histology plates for AnatoLab.

Authors original two-tone schematic cross-section drawings (900x600) with
labeled leader lines — in-repo, project-licensed artwork, no photographic
content, no external text copied. Theme-neutral: the plate carries its own
light paper field so it reads on light AND dark app stages; ink #0c1210,
accents #e8604c (coral) / #0e8f86 (teal).
"""
import os

OUT = "public/assets/plates"
INK = "#0c1210"
CORAL = "#e8604c"
TEAL = "#0e8f86"
PAPER = "#f7f7f2"
FIELD = "#ffffff"
SOFT = "#eef0ec"
FONT = "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"

TITLE = 36
SUBTITLE = 13.5
LABEL = 13.5

plates = []


def plate(fn):
    plates.append(fn)
    return fn


class Svg:
    def __init__(self, title, subtitle):
        self.parts = []
        self.labels = 0
        self.title = title
        self.subtitle = subtitle
        # the paper field — reads on any app stage
        self.rect(0, 0, 900, 600, fill=PAPER, stroke="none")

    def raw(self, s):
        self.parts.append(s)

    def rect(self, x, y, w, h, rx=0, fill=FIELD, stroke=INK, sw=1.6, extra=""):
        rx_attr = f' rx="{rx}"' if rx else ""
        self.parts.append(
            f'<rect x="{x:g}" y="{y:g}" width="{w:g}" height="{h:g}"{rx_attr} fill="{fill}" stroke="{stroke}" stroke-width="{sw:g}"{extra}/>'
        )

    def circle(self, cx, cy, r, fill=FIELD, stroke=INK, sw=1.6, extra=""):
        self.parts.append(
            f'<circle cx="{cx:g}" cy="{cy:g}" r="{r:g}" fill="{fill}" stroke="{stroke}" stroke-width="{sw:g}"{extra}/>'
        )

    def ellipse(self, cx, cy, rx, ry, fill=FIELD, stroke=INK, sw=1.6, extra="", rotate=None):
        rot = f' transform="rotate({rotate[0]:g} {cx:g} {cy:g})"' if rotate else ""
        self.parts.append(
            f'<ellipse cx="{cx:g}" cy="{cy:g}" rx="{rx:g}" ry="{ry:g}" fill="{fill}" stroke="{stroke}" stroke-width="{sw:g}"{rot}{extra}/>'
        )

    def path(self, d, fill="none", stroke=INK, sw=1.6, extra="", close=False):
        f = fill
        if close:
            f = fill
        self.parts.append(f'<path d="{d}" fill="{f}" stroke="{stroke}" stroke-width="{sw:g}"{extra}/>')

    def line(self, x1, y1, x2, y2, stroke=INK, sw=1.6, dash=None):
        dash_attr = f' stroke-dasharray="{dash}"' if dash else ""
        self.parts.append(
            f'<line x1="{x1:g}" y1="{y1:g}" x2="{x2:g}" y2="{y2:g}" stroke="{stroke}" stroke-width="{sw:g}"{dash_attr}/>'
        )

    def text(self, x, y, s, size=LABEL, weight=400, fill=INK, anchor="start", style=""):
        s = s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
        self.parts.append(
            f'<text x="{x:g}" y="{y:g}" font-family="{FONT}" font-size="{size:g}" font-weight="{weight}" fill="{fill}" text-anchor="{anchor}"{style}>{s}</text>'
        )

    def label(self, fx, fy, tx, ty, text, anchor=None, color=INK, size=LABEL, weight=600):
        """A leader: dot on the feature, elbow line to the text."""
        self.labels += 1
        self.circle(fx, fy, 3.2, fill=color, stroke="none")
        # an elbow leader: feature -> (tx, ty) with a horizontal tail
        self.line(fx, fy, tx, ty, stroke=color, sw=1.1)
        if anchor is None:
            anchor = "start" if tx >= fx else "end"
        tx2 = tx + (6 if anchor == "start" else -6)
        self.text(tx2, ty + 4, text, size=size, weight=weight, fill=color, anchor=anchor)
        return self

    def title_block(self):
        self.text(26, 40, self.title, size=TITLE, weight=800)
        self.text(26, 60, self.subtitle + " — original schematic drawing · AnatoLab offline plate pack", size=SUBTITLE, fill="#5a625c")
        self.line(26, 70, 470, 70, stroke="#c9cfc6", sw=1)

    def render(self):
        body = "\n  ".join(self.parts)
        return (
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 600" role="img" aria-label="{self.title} — schematic plate">\n'
            f'  <desc>Original schematic cross-section drawing. Plate pack — AnatoLab.</desc>\n  {body}\n</svg>\n'
        )


def esc(s):
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


# ————————————————————————— 1 · thick skin —————————————————————————
@plate
def hist_skin():
    s = Svg("Thick skin — epidermis, dermis and hypodermis", "Schematic plate · H&E reading")
    X0, X1 = 250, 585
    # epidermis band layers
    s.rect(X0, 120, X1 - X0, 52, fill=SOFT)  # stratum corneum zone
    # stacked flat cells in the corneum
    for i in range(5):
        y = 126 + i * 10
        s.line(X0 + 8, y, X1 - 8, y, stroke="#9aa39a", sw=1.1)
    s.rect(X0, 172, X1 - X0, 14, fill=FIELD)  # granulosum
    for x in range(X0 + 16, X1 - 10, 34):
        s.ellipse(x, 179, 12, 5.6, fill=FIELD, stroke=INK, sw=1.2)
    s.rect(X0, 186, X1 - X0, 52, fill=FIELD)  # spinosum
    for x in range(X0 + 14, X1 - 12, 30):
        for y in range(194, 232, 18):
            s.ellipse(x, y, 12, 7.2, fill=FIELD, stroke=INK, sw=1.1)
    # basale — one row of cuboidal cells
    for x in range(X0 + 13, X1 - 10, 26):
        s.ellipse(x, 246, 11.5, 7.5, fill=SOFT, stroke=INK, sw=1.2)
    # dermo-epidermal junction with papillae
    d = f"M {X0} 254"
    x = X0
    while x < X1:
        d += f" q 22 -26 44 0"
        x += 44
    s.path(d + f" L {X1} 262 L {X0} 262 Z", fill="#f2e3d9", stroke=INK)
    # papillary dermis
    s.rect(X0, 262, X1 - X0, 84, fill="#f6e7e2", stroke="none")
    s.rect(X0, 262, X1 - X0, 84, fill="none", stroke=INK)
    s.line(X0, 262, X1, 262, stroke=INK, sw=0.8)
    # reticular dermis
    s.rect(X0, 346, X1 - X0, 92, fill="#f2d9d2", stroke=INK)
    for i in range(9):  # coarse collagen weave
        s.line(X0 + 12 + i * 36, 352, X0 - 8 + i * 36, 432, stroke="#c98d7f", sw=1.4)
        s.line(X0 - 4 + i * 38, 352, X0 + 18 + i * 36, 432, stroke="#c98d7f", sw=1.4)
    # hypodermis — adipose lobules
    s.rect(X0, 438, X1 - X0, 102, fill="#fbf3ea", stroke=INK)
    for row in range(2):
        for i in range(6):
            cx = X0 + 30 + (i * 56 if row == 0 else i * 56 + 28)
            cy = 462 + row * 50
            s.circle(cx, cy, 22, fill=FIELD, stroke=INK, sw=1.3)
            s.ellipse(cx, cy + 4, 9, 5, fill=SOFT, stroke=INK, sw=0.9)
    # eccrine coil + duct
    s.circle(520, 566, 26, fill=SOFT, stroke=INK)
    s.path("M 520 540 q 26 18 6 40 q -24 14 -10 -6", fill="none", stroke=TEAL, sw=2.2)
    s.path(f"M 520 540 L 520 346 L 520 254", fill="none", stroke=TEAL, sw=2.2, extra=' stroke-dasharray="1 0"')
    s.line(520, 438, 520, 254, stroke=TEAL, sw=2.2)
    # pacinian corpuscle deep in dermis
    for r in (14, 10.5, 7):
        s.ellipse(300, 392, r, 17, fill=FIELD, stroke=INK, sw=1.1)
    s.ellipse(300, 392, 3, 12, fill=CORAL, stroke="none")
    # a melanocyte with dendrites in the basale
    s.circle(418, 243, 5, fill=CORAL, stroke="none")
    s.line(418, 243, 402, 246, stroke=CORAL, sw=1.4)
    s.line(418, 243, 434, 240, stroke=CORAL, sw=1.4)
    # labels
    s.label((X0 + X1) / 2, 132, 150, 120, "Stratum corneum")
    s.label(320, 179, 150, 158, "Stratum granulosum")
    s.label(420, 208, 150, 196, "Stratum spinosum")
    s.label(310, 246, 150, 234, "Stratum basale")
    s.label(396, 248, 660, 236, "Keratinocyte")
    s.label(424, 240, 660, 268, "Melanocyte (dendritic)")
    s.label(294, 244, 660, 120, "Epidermis")
    s.label(296, 258, 660, 148, "Dermal papilla")
    s.label(320, 300, 660, 296, "Papillary dermis")
    s.label(400, 380, 660, 330, "Reticular dermis (collagen)")
    s.label(312, 392, 150, 300, "Pacinian corpuscle")
    s.label(470, 462, 660, 372, "Hypodermis (adipose lobules)")
    s.label(534, 560, 660, 424, "Eccrine sweat gland")
    s.label(520, 330, 660, 404, "Sweat duct")
    s.raw('<text x="26" y="590" font-family="' + FONT + '" font-size="11" fill="#7a827b">Thick (palmoplantar) skin carries no hair follicles — eccrine ducts are the adnexal landmarks.</text>')
    s.title_block()
    return s


# ————————————————————————— 2 · compact bone —————————————————————————
@plate
def hist_compact_bone():
    s = Svg("Compact bone — osteons in cross-section", "Schematic plate · H&E reading")
    s.rect(120, 100, 620, 420, fill=FIELD, stroke=INK, sw=2)
    # circumferential lamellae bands at the edges
    for i in range(3):
        s.rect(128 + i * 13, 108 + i * 13, 604 - i * 26, 404 - i * 26, fill="none", stroke="#b9beb4", sw=1.1)
    s.text(158, 130, "Outer circumferential lamellae", size=11.5, fill="#66706a")
    # osteons
    def osteon(cx, cy, r, rings=4):
        for k in range(rings, 0, -1):
            s.circle(cx, cy, r * k / rings, fill=FIELD if k % 2 else SOFT, stroke=INK, sw=1.1)
        s.circle(cx, cy, r / rings + 5, fill=SOFT, stroke=INK, sw=1.3)
        # osteocytes in lacunae between rings
        import math
        for ring in range(rings):
            rr = r * (ring + 0.5) / rings
            n = 8
            for j in range(n):
                a = 2 * math.pi * j / n + ring * 0.4
                lx, ly = cx + rr * math.cos(a), cy + rr * math.sin(a)
                s.ellipse(lx, ly, 5, 3, fill=SOFT, stroke=INK, sw=0.9, rotate=(math.degrees(a), lx, ly))
    osteon(280, 220, 64)
    osteon(500, 170, 52)
    osteon(580, 330, 70)
    osteon(330, 390, 58)
    # interstitial lamellae — partial arcs between osteons
    import math
    for (cx, cy, r, a0, a1) in [(420, 300, 40, 0.4, 2.4), (200, 330, 46, 1.2, 3.6), (430, 420, 36, 2.6, 5.4)]:
        d = f"M {cx + r * math.cos(a0):.0f} {cy + r * math.sin(a0):.0f} A {r} {r} 0 0 1 {cx + r * math.cos(a1):.0f} {cy + r * math.sin(a1):.0f}"
        s.path(d, stroke="#8f968d", sw=1.2)
    # volkmann canal crossing
    s.line(470, 500, 250, 118, stroke=TEAL, sw=4)
    s.line(470, 500, 250, 118, stroke=FIELD, sw=1.6, dash="6 6")
    # osteoclast in a resorption bay
    s.ellipse(200, 470, 26, 13, fill=FIELD, stroke=INK)
    for i in range(3):
        s.circle(190 + i * 10, 467 + (i % 2) * 5, 4, fill=CORAL, stroke="none")
    s.label(280, 220, 150, 150, "Osteon (Haversian system)")
    s.label(280, 220 + 21, 150, 186, "Central (Haversian) canal")
    s.label(246, 172, 150, 222, "Lamella")
    s.label(315, 252, 150, 258, "Lacuna")
    s.label(322, 238, 150, 292, "Osteocyte")
    s.label(500, 170, 660, 140, "Canaliculi")
    s.line(330, 244, 344, 258, stroke=CORAL, sw=0.9)
    s.line(336, 236, 352, 250, stroke=CORAL, sw=0.9)
    s.label(500, 170 + 13, 660, 176, "Interstitial lamellae")
    s.label(420, 300, 660, 210, "Volkmann's canal")
    s.label(560, 470, 660, 246, "Osteoclast in Howship's lacuna")
    s.label(620, 320, 660, 282, "Circumferential lamellae")
    s.label(160, 160, 150, 320, "Compact bone (femur shaft)")
    s.line(150, 130, 150, 160, stroke=CORAL, sw=1.2)
    s.circle(150, 145, 3.2, fill=CORAL, stroke="none")
    s.raw('<text x="26" y="590" font-family="' + FONT + '" font-size="11" fill="#7a827b">Osteons run the long axis of the shaft — this section is cut transverse to it.</text>')
    s.title_block()
    return s


# ————————————————————————— 3 · skeletal muscle —————————————————————————
@plate
def hist_skeletal_muscle():
    s = Svg("Skeletal muscle — longitudinal section", "Schematic plate · striations and connective tissue")
    # perimysium envelope
    s.rect(110, 120, 660, 380, fill=FIELD, stroke=INK, sw=2)
    fibers_y = [150, 218, 286, 354, 422]
    for fy in fibers_y:
        s.rect(122, fy - 24, 636, 48, fill=SOFT, stroke=INK, sw=1.3)
        # striations
        x = 130
        dark = False
        while x < 750:
            if dark:
                s.line(x, fy - 24, x, fy + 24, stroke="#7c8378", sw=2.2)
                x += 30
            else:
                x += 12
            dark = not dark
        # sarcolemma edge + peripheral nuclei
        for nx in (200, 360, 520, 680):
            s.ellipse(nx, fy - 17, 13, 5.5, fill=FIELD, stroke=INK, sw=1.2)
    # z-lines: crisp vertical lines across one fiber for the sarcomere callout
    for zx in (300, 372):
        s.line(zx, 262, zx, 310, stroke=CORAL, sw=2.4)
    # endomysium between fibers
    s.line(122, 192, 758, 192, stroke=TEAL, sw=1.4, dash="5 5")
    s.line(122, 260, 758, 260, stroke=TEAL, sw=1.4, dash="5 5")
    s.line(122, 328, 758, 328, stroke=TEAL, sw=1.4, dash="5 5")
    s.line(122, 396, 758, 396, stroke=TEAL, sw=1.4, dash="5 5")
    # muscle spindle — capsule at the left end of one perimysial bundle
    s.ellipse(210, 240, 66, 20, fill=FIELD, stroke=INK, sw=1.6)
    s.ellipse(210, 240, 46, 9, fill=SOFT, stroke=INK, sw=1.1)
    for i in range(4):
        s.ellipse(178 + i * 22, 240, 8, 4.4, fill=FIELD, stroke=INK, sw=0.9)
    # motor axon with branches
    s.path("M 770 480 q -90 -40 -160 -60 q -60 -16 -110 -46", fill="none", stroke=CORAL, sw=2.4)
    s.path("M 640 402 q -40 -20 -64 -46", fill="none", stroke=CORAL, sw=1.6)
    s.path("M 600 374 q -18 -24 -20 -52", fill="none", stroke=CORAL, sw=1.6)
    for (bx, by) in [(580, 322), (576, 356), (616, 392)]:
        s.circle(bx, by, 3.4, fill=CORAL, stroke="none")
    # labels
    s.label(240, 150, 150, 120, "Skeletal muscle fibre (biceps brachii)")
    s.label(430, 150, 660, 116, "Striations (A and I bands)")
    s.label(336, 286, 150, 152, "Sarcomere", color=CORAL)
    s.label(300, 286, 150, 186, "Z-line", color=CORAL)
    s.label(340, 270, 660, 152, "A band (dark)")
    s.label(286, 296, 150, 218, "I band (light)")
    s.label(360, 269, 660, 188, "Peripheral nucleus (perinuclear)")
    s.label(700, 150, 660, 218, "Sarcolemma")
    s.label(640, 194, 660, 246, "Endomysium", color=TEAL)
    s.label(748, 120, 660, 274, "Perimysium")
    s.label(210, 240, 150, 252, "Muscle spindle (intrafusal fibres)")
    s.label(700, 440, 660, 302, "Motor axon (motor unit)", color=CORAL)
    s.label(576, 356, 660, 330, "Neuromuscular junction")
    s.raw('<text x="26" y="590" font-family="' + FONT + '" font-size="11" fill="#7a827b">Nuclei sit at the fibre periphery — the quick tell against cardiac and smooth muscle.</text>')
    s.title_block()
    return s


# ————————————————————————— 4 · alveolus —————————————————————————
@plate
def hist_alveolus():
    s = Svg("Lung — alveolar walls and capillary bed", "Schematic plate · the blood–air barrier")
    # alveolar sac cluster — interlocking thin-walled circles
    import math
    centers = [(300, 200, 84), (452, 176, 76), (560, 268, 66), (430, 306, 82), (286, 330, 78), (170, 300, 62), (560, 150, 52), (610, 368, 44)]
    for (cx, cy, r) in centers:
        s.circle(cx, cy, r, fill=FIELD, stroke=INK, sw=1.6)
    # thin walls double line on two featured alveoli
    s.circle(430, 306, 74, fill="none", stroke="#9aa39a", sw=0.8)
    s.circle(452, 176, 68, fill="none", stroke="#9aa39a", sw=0.8)
    # pore of Kohn
    s.circle(350, 258, 8, fill=PAPER, stroke=CORAL, sw=1.4)
    # inside the featured alveolus: type I squamous + type II cuboidal + macrophage + surfactant line
    s.ellipse(430, 244, 40, 7, fill=SOFT, stroke=INK, sw=1.1)
    s.ellipse(406, 366, 16, 10, fill=SOFT, stroke=INK, sw=1.3)
    s.ellipse(466, 358, 17, 11, fill=FIELD, stroke=CORAL, sw=1.6)
    for i in range(4):
        s.circle(460 - i * 7, 352 + i * 6, 2.6, fill=CORAL, stroke="none")
    s.circle(384, 320, 13, fill=CORAL, stroke=INK, sw=1.1)
    # capillary inside the wall with erythrocytes
    s.path("M 380 380 q 34 -18 66 -8 q 30 9 54 -6", fill="none", stroke=TEAL, sw=7)
    s.path("M 380 380 q 34 -18 66 -8 q 30 9 54 -6", fill="none", stroke=FIELD, sw=3.4)
    for cx in (396, 420, 444, 468, 490):
        s.circle(cx, 374 - abs(cx - 444) * 0.12, 5.5, fill=SOFT, stroke=TEAL, sw=1.1)
    # elastic fibres
    s.line(250, 392, 498, 398, stroke="#b98a6f", sw=1.4, dash="7 5")
    # alveolar duct + terminal bronchiole at the upper right
    s.path("M 700 120 q -60 8 -88 40", fill="none", stroke=INK, sw=1.8)
    s.path("M 700 112 q -60 8 -88 44", fill="none", stroke=INK, sw=1.8)
    s.path("M 690 108 q 40 -20 70 -6", fill="none", stroke=INK, sw=1.8)
    for i in range(3):
        s.ellipse(660 + i * 8, 106 - i * 6, 7, 4, fill=SOFT, stroke=INK, sw=1)
    s.label(300, 200, 150, 130, "Alveolus")
    s.label(560, 268, 660, 120, "Alveolar sac")
    s.label(640, 140, 660, 148, "Alveolar duct")
    s.label(430, 244, 660, 176, "Type I pneumocyte (squamous)")
    s.label(406, 366, 150, 396, "Type II pneumocyte (surfactant)")
    s.label(470, 352, 660, 210, "Surfactant film")
    s.label(384, 320, 150, 200, "Alveolar macrophage (dust cell)", color=CORAL)
    s.label(470, 372, 660, 244, "Respiratory membrane (blood–air barrier)")
    s.label(420, 374, 150, 232, "Pulmonary capillary", color=TEAL)
    s.label(444, 373, 150, 264, "Erythrocytes")
    s.label(350, 258, 150, 296, "Interalveolar pore (of Kohn)", color=CORAL)
    s.label(330, 396, 660, 280, "Elastic fibres")
    s.label(672, 96, 660, 308, "Terminal bronchiole")
    s.label(300, 244, 150, 330, "Thin alveolar wall (septum)")
    s.raw('<text x="26" y="590" font-family="' + FONT + '" font-size="11" fill="#7a827b">Gas crosses type I cells, a shared basement membrane and the capillary endothelium — three leaves, under a micron.</text>')
    s.title_block()
    return s


# ————————————————————————— 5 · colon —————————————————————————
@plate
def hist_colon():
    s = Svg("Large intestine — crypts of Lieberkühn", "Schematic plate · the concentric wall")
    X0, X1 = 200, 620
    # lumen band
    s.rect(X0, 96, X1 - X0, 54, fill=SOFT, stroke=INK, sw=1.6)
    # mucosa with straight test-tube crypts
    s.rect(X0, 150, X1 - X0, 150, fill="#f6e7e2", stroke=INK, sw=1.6)
    for i in range(9):
        cx = X0 + 24 + i * 44
        s.rect(cx, 156, 30, 138, rx=14, fill=FIELD, stroke=INK, sw=1.4)
        # goblet cells inside the crypt
        for j in range(4):
            s.circle(cx + 15, 172 + j * 32, 7.5, fill=SOFT, stroke=INK, sw=1.1)
        s.circle(cx + 15, 296 - 8, 6.5, fill=FIELD, stroke=INK, sw=1.1)
    # muscularis mucosae
    s.rect(X0, 300, X1 - X0, 14, fill=CORAL, stroke=INK, sw=1.2, extra=' opacity="0.35"')
    # submucosa
    s.rect(X0, 314, X1 - X0, 90, fill="#fbf3ea", stroke=INK, sw=1.4)
    for i in range(7):
        s.ellipse(X0 + 40 + i * 58, 358, 20, 9, fill=FIELD, stroke="#b9a893", sw=1.1, rotate=(-18, X0 + 40 + i * 58, 358))
    # inner circular muscle
    s.rect(X0, 404, X1 - X0, 58, fill="#f2d9d2", stroke=INK, sw=1.4)
    for i in range(11):
        s.ellipse(X0 + 20 + i * 38, 433, 12, 22, fill="none", stroke="#8f5c50", sw=1.2)
    # myenteric plexus ganglia between the muscle layers
    for gx in (280, 420, 560):
        s.ellipse(gx, 474, 20, 12, fill=SOFT, stroke=INK, sw=1.4)
        s.circle(gx - 6, 472, 3.4, fill=CORAL, stroke="none")
        s.circle(gx + 5, 476, 3, fill=CORAL, stroke="none")
    # outer longitudinal muscle — gathered as a taenia
    s.rect(X0, 486, X1 - X0, 56, fill="#f2d9d2", stroke=INK, sw=1.4)
    s.rect(X0 + 150, 486, 120, 56, fill="#e8c9bf", stroke=INK, sw=1.8)
    for i in range(8):
        s.ellipse(X0 + 166 + i * 15, 514, 8, 20, fill="none", stroke="#8f5c50", sw=1.1)
    # serosa
    s.rect(X0, 542, X1 - X0, 22, fill=FIELD, stroke=INK, sw=1.6)
    s.label(410, 120, 150, 110, "Lumen")
    s.label(300, 200, 150, 140, "Crypt of Lieberkühn")
    s.label(253, 204, 150, 170, "Goblet cell (mucus)")
    s.label(420, 180, 660, 130, "Mucosa")
    s.label(560, 306, 660, 160, "Muscularis mucosae")
    s.label(560, 358, 660, 190, "Submucosa")
    s.label(300, 433, 150, 200, "Inner circular muscle")
    s.label(420, 474, 660, 220, "Myenteric (Auerbach) plexus")
    s.label(300, 514, 150, 230, "Outer longitudinal muscle")
    s.label(280, 514, 150, 260, "Taenia coli (muscle gathered)")
    s.label(560, 552, 660, 250, "Serosa")
    s.label(210, 160, 150, 290, "Lamina propria (between crypts)")
    s.raw('<text x="26" y="590" font-family="' + FONT + '" font-size="11" fill="#7a827b">Crypts are straight and goblet-dense — no villi; the taenia gathers the outer muscle into three flat bands.</text>')
    s.title_block()
    return s


# ————————————————————————— 6 · kidney cortex —————————————————————————
@plate
def hist_kidney():
    s = Svg("Kidney cortex — glomeruli and tubules", "Schematic plate · the cortical labyrinth")
    s.rect(110, 96, 640, 440, fill=FIELD, stroke=INK, sw=2)
    # scattered proximal tubule cross-sections (big, brush border) + distal (smaller, clear)
    import math, random
    random.seed(7)
    pts = []
    for i in range(14):
        x = 150 + (i % 7) * 85 + random.randint(-14, 14)
        y = 320 + (i // 7) * 96 + random.randint(-16, 16)
        pts.append((x, y))
        s.circle(x, y, 26, fill=SOFT, stroke=INK, sw=1.4)
        for a in range(0, 360, 30):
            s.line(x + 18 * math.cos(math.radians(a)), y + 18 * math.sin(math.radians(a)), x + 24 * math.cos(math.radians(a)), y + 24 * math.sin(math.radians(a)), stroke="#8f968d", sw=1)
    for i in range(5):
        x = 180 + i * 118 + random.randint(-10, 10)
        y = 160 + random.randint(-8, 18)
        s.circle(x, y, 20, fill=FIELD, stroke=INK, sw=1.4)
        s.circle(x, y, 11, fill="none", stroke=INK, sw=0.8)
    # the glomerulus — a coiled capillary ball inside Bowman's capsule
    gx, gy = 470, 220
    s.circle(gx, gy, 76, fill=FIELD, stroke=INK, sw=2)  # capsule outer (parietal)
    s.circle(gx, gy, 56, fill="#fdeeea", stroke="none")
    # capillary coil
    random.seed(3)
    for i in range(5):
        d = f"M {gx - 34 + i * 4} {gy + 10 - i * 8}"
        d += f" q {20 + i * 3} {-40 + i * 4} {46 - i * 5} {-6 - i * 5}"
        d += f" q {18 + i * 2} {34 - i * 3} {-12 - i * 3} {22 + i * 4}"
        s.path(d, stroke=CORAL, sw=3.4, fill="none")
    # urinary space ring
    s.circle(gx, gy, 66, fill="none", stroke="#b9c2ba", sw=1)
    # afferent + efferent arterioles at the vascular pole
    s.path(f"M {gx - 76} {gy + 44} q 30 10 44 -8", fill="none", stroke=CORAL, sw=5)
    s.path(f"M {gx + 76} {gy + 48} q -28 8 -44 -10", fill="none", stroke=CORAL, sw=4)
    # macula densa + JG cells at the far pole (distal tubule touching the pole)
    s.path(f"M {gx + 40} {gy + 76} q 20 26 52 30", fill="none", stroke=INK, sw=1.6)
    s.ellipse(gx + 96, gy + 106, 34, 17, fill=FIELD, stroke=INK, sw=1.4)
    for i in range(5):
        s.ellipse(gx + 78 + i * 8, gy + 99, 5, 9, fill=SOFT, stroke=INK, sw=0.9, rotate=(-14, gx + 78 + i * 8, gy + 99))
    s.ellipse(gx - 62 + 26, gy + 52, 22, 9, fill=FIELD, stroke=CORAL, sw=1.6, rotate=(-30, gx - 36, gy + 52))
    # peritubular capillary
    s.path("M 660 420 q 40 -30 26 -66 q -10 -28 -44 -30", fill="none", stroke=TEAL, sw=3.6)
    s.label(gx, gy - 20, 150, 130, "Glomerulus (capillary coil)")
    s.label(gx, gy - 66, 660, 120, "Bowman's capsule (parietal layer)")
    s.label(gx - 52, gy - 40, 150, 164, "Bowman's (urinary) space")
    s.label(gx - 76, gy + 44, 150, 198, "Afferent arteriole", color=CORAL)
    s.label(gx + 76, gy + 48, 660, 154, "Efferent arteriole", color=CORAL)
    s.label(gx + 96, gy + 99, 660, 188, "Macula densa")
    s.label(gx - 36, gy + 52, 660, 222, "Juxtaglomerular cells", color=CORAL)
    s.label(180, 160, 150, 232, "Distal convoluted tubule")
    s.label(200, 350, 150, 266, "Proximal convoluted tubule (brush border)")
    s.label(230, 410, 150, 300, "Renal cortex")
    s.label(660, 396, 660, 256, "Peritubular capillary", color=TEAL)
    s.label(540, 480, 660, 290, "Loop of Henle (descending limb)")
    s.label(300, 330, 150, 334, "Tubule lumen")
    s.raw('<text x="26" y="590" font-family="' + FONT + '" font-size="11" fill="#7a827b">The proximal lumen reads fuzzy (the brush border); the distal lumen reads open and clean — the everyday cortical call.</text>')
    s.title_block()
    return s


# ————————————————————————— 7 · blood smear —————————————————————————
@plate
def hist_blood_smear():
    s = Svg("Peripheral blood smear — erythrocytes and leukocytes", "Schematic plate · cell shapes")
    # plasma field
    s.rect(110, 96, 640, 440, fill=SOFT, stroke=INK, sw=2)
    import math, random
    random.seed(11)
    # a loose field of erythrocytes
    placed = []
    def place(x, y, r):
        for (px, py, pr) in placed:
            if (px - x) ** 2 + (py - y) ** 2 < (pr + r + 6) ** 2:
                return False
        placed.append((x, y, r))
        return True
    # rouleaux stack — three overlapping discs
    for i in range(3):
        cx, cy = 260 + i * 20, 480 - i * 13
        s.circle(cx, cy, 26, fill=FIELD, stroke=INK, sw=1.6)
        s.circle(cx, cy, 11, fill="none", stroke="#b9beb4", sw=1.4)
        placed.append((cx, cy, 26))
    for i in range(30):
        x = 150 + random.randint(0, 560)
        y = 130 + random.randint(0, 350)
        if place(x, y, 24):
            s.circle(x, y, 24, fill=FIELD, stroke=INK, sw=1.6)
            s.circle(x, y, 10, fill="none", stroke="#b9beb4", sw=1.4)
    # neutrophil — 3-lobed nucleus
    nx, ny = 420, 210
    s.circle(nx, ny, 42, fill=FIELD, stroke=INK, sw=2)
    for (ox, oy, r) in [(-16, -10, 15), (12, -16, 14), (16, 12, 13), (-12, 16, 12)]:
        s.circle(nx + ox, ny + oy, r, fill="#d8c9e8", stroke=INK, sw=1.3)
    # lymphocyte — round nucleus, thin rim
    lx, ly = 600, 300
    s.circle(lx, ly, 38, fill=FIELD, stroke=INK, sw=2)
    s.circle(lx, ly, 27, fill="#5a4a8a", stroke=INK, sw=1.3)
    # monocyte — kidney nucleus, wider cytoplasm
    mx, my = 250, 260
    s.circle(mx, my, 46, fill=FIELD, stroke=INK, sw=2)
    s.ellipse(mx - 4, my, 26, 18, fill="#d8c9e8", stroke=INK, sw=1.3, rotate=(-28, mx - 4, my))
    # eosinophil — bilobed nucleus + coral granules
    ex, ey = 560, 450
    s.circle(ex, ey, 40, fill=FIELD, stroke=INK, sw=2)
    s.ellipse(ex - 12, ey - 10, 12, 9, fill="#d8c9e8", stroke=INK, sw=1.2)
    s.ellipse(ex + 14, ey + 10, 12, 9, fill="#d8c9e8", stroke=INK, sw=1.2)
    for i in range(12):
        a = random.uniform(0, 6.28)
        rr = random.uniform(8, 30)
        s.circle(ex + rr * math.cos(a), ey + rr * math.sin(a), 2.6, fill=CORAL, stroke="none")
    # basophil — big dark-purple granules
    bx, by = 330, 380
    s.circle(bx, by, 36, fill=FIELD, stroke=INK, sw=2)
    for i in range(16):
        a = random.uniform(0, 6.28)
        rr = random.uniform(6, 26)
        s.circle(bx + rr * math.cos(a), by + rr * math.sin(a), 3.4, fill="#5a4a8a", stroke="none")
    # platelets — small dark fragments
    for i in range(8):
        px = 470 + random.randint(-70, 90)
        py = 150 + random.randint(-20, 90)
        s.circle(px, py, 4.5, fill=INK, stroke="none")
    s.label(nx, ny, 150, 120, "Neutrophil (segmented nucleus)")
    s.label(nx - 16, ny - 10, 150, 154, "Nuclear lobes")
    s.label(lx, ly, 660, 120, "Lymphocyte (round nucleus, thin rim)")
    s.label(mx, my, 150, 190, "Monocyte (kidney-shaped nucleus)")
    s.label(ex, ey, 660, 154, "Eosinophil (bilobed + granules)")
    s.label(bx, by, 150, 226, "Basophil (dense granules)")
    s.label(470, 150, 660, 188, "Platelets (cell fragments)")
    s.label(200, 200, 150, 258, "Erythrocyte (biconcave disc)")
    s.label(200, 200, 660, 222, "Central pallor — hemoglobin")
    s.label(680, 200, 660, 256, "Plasma (the film background)")
    s.label(300, 480, 150, 290, "Rouleaux (stacked discs)")
    s.label(560, 150, 660, 290, "Leukocyte (the nucleated minority)")
    s.raw('<text x="26" y="590" font-family="' + FONT + '" font-size="11" fill="#7a827b">Erythrocytes dominate the field; leukocytes are named by nuclear shape first, granule color second.</text>')
    s.title_block()
    return s


# ————————————————————————— 8 · small intestine —————————————————————————
@plate
def hist_small_intestine():
    s = Svg("Small intestine — villi and epithelial lining", "Schematic plate · the absorptive mucosa")
    X0, X1 = 210, 610
    # lumen
    s.rect(X0, 96, X1 - X0, 250, fill=SOFT, stroke=INK, sw=1.6)
    # villi — fingers up into the lumen
    villi = [X0 + 34, X0 + 118, X0 + 202, X0 + 286, X0 + 352]
    for vx in villi:
        h = 150 if vx != X0 + 118 else 128
        s.rect(vx, 150, 44, 196, rx=22, fill="#f6e7e2", stroke=INK, sw=1.5)
        # brush border along the villus edge
        for a in range(150, 344, 12):
            s.line(vx - 3, a, vx - 9, a - 2, stroke="#8f968d", sw=0.9)
            s.line(vx + 47, a, vx + 53, a - 2, stroke="#8f968d", sw=0.9)
        # goblet cells
        for gy in (190, 260, 320):
            s.circle(vx + 22, gy, 8, fill=FIELD, stroke=INK, sw=1.2)
        # central lacteal
        s.line(vx + 22, 168, vx + 22, 336, stroke=TEAL, sw=4)
        s.line(vx + 22, 168, vx + 22, 336, stroke=FIELD, sw=1.4, dash="6 5")
        # enterocyte nuclei row along the edge
        for ny in (172, 226, 280):
            s.ellipse(vx + 11, ny, 6, 9, fill=SOFT, stroke=INK, sw=0.9)
            s.ellipse(vx + 33, ny + 18, 6, 9, fill=SOFT, stroke=INK, sw=0.9)
    # mucosa base with crypts
    s.rect(X0, 346, X1 - X0, 96, fill="#f6e7e2", stroke=INK, sw=1.6)
    for i in range(6):
        cx = X0 + 30 + i * 62
        s.rect(cx, 352, 26, 84, rx=12, fill=FIELD, stroke=INK, sw=1.3)
        s.circle(cx + 13, 372, 6, fill=SOFT, stroke=INK, sw=0.9)
        s.circle(cx + 13, 400, 6, fill=SOFT, stroke=INK, sw=0.9)
    # muscularis mucosae
    s.rect(X0, 442, X1 - X0, 12, fill=CORAL, stroke=INK, sw=1, extra=' opacity="0.35"')
    # submucosa
    s.rect(X0, 454, X1 - X0, 62, fill="#fbf3ea", stroke=INK, sw=1.4)
    for i in range(6):
        s.ellipse(X0 + 36 + i * 62, 486, 20, 8, fill=FIELD, stroke="#b9a893", sw=1.1, rotate=(14, X0 + 36 + i * 62, 486))
    # circular muscle + plexus
    s.rect(X0, 516, X1 - X0, 42, fill="#f2d9d2", stroke=INK, sw=1.4)
    for gx in (300, 440, 560):
        s.ellipse(gx, 537, 17, 10, fill=SOFT, stroke=INK, sw=1.3)
        s.circle(gx - 5, 536, 3, fill=CORAL, stroke="none")
    s.label(villi[0] + 22, 160, 150, 110, "Intestinal villus")
    s.label(villi[1] + 22, 262, 150, 144, "Goblet cell (mucus)")
    s.label(villi[2] + 30, 226, 150, 178, "Enterocyte (absorptive cell)")
    s.label(villi[3] + 22, 250, 150, 212, "Central lacteal", color=TEAL)
    s.label(villi[1] + 4, 190, 660, 116, "Brush border (microvilli)")
    s.label(X0 + 60, 390, 150, 246, "Intestinal crypt (of Lieberkühn)")
    s.label(villi[0] + 40, 300, 660, 146, "Lumen")
    s.label(X0 + 300, 330, 660, 180, "Lamina propria (core of the villus)")
    s.label(560, 448, 660, 214, "Muscularis mucosae")
    s.label(300, 486, 150, 280, "Submucosa")
    s.label(400, 537, 660, 248, "Circular muscle + myenteric plexus")
    s.label(280, 537, 150, 314, "Auerbach plexus ganglion")
    s.raw('<text x="26" y="590" font-family="' + FONT + '" font-size="11" fill="#7a827b">Villi plus crypts — the small bowel doubles its surface twice: folds, villi, then microvilli on every enterocyte.</text>')
    s.title_block()
    return s


# ————————————————————————— 9 · lymph node —————————————————————————
@plate
def hist_lymph_node():
    s = Svg("Lymph node — cortex, germinal centres and medulla", "Schematic plate · the lymphatic filter")
    import math
    cx, cy, R = 430, 300, 185
    # capsule bean: a big circle + a hilum notch at the bottom right
    s.circle(cx, cy, R, fill=FIELD, stroke=INK, sw=2.4)
    # cortex band (outer ring)
    s.circle(cx, cy, R - 12, fill="#fdeeea", stroke="none")
    s.circle(cx, cy, R - 66, fill=FIELD, stroke=INK, sw=1.2)
    # follicles with germinal centers around the cortex
    for i in range(7):
        a = math.radians(-90 + i * 51)
        fx, fy = cx + (R - 40) * math.cos(a), cy + (R - 40) * math.sin(a)
        s.circle(fx, fy, 22, fill=SOFT, stroke=INK, sw=1.3)
        s.circle(fx, fy, 12, fill="#fdeeea", stroke=CORAL, sw=1.4)
    # paracortex band (deeper T zone)
    s.circle(cx, cy, R - 66, fill="#eef0ec", stroke="none")
    s.circle(cx, cy, R - 108, fill=FIELD, stroke=INK, sw=1.1)
    # medulla — cords and sinuses
    for i in range(5):
        a = math.radians(i * 72 - 90)
        mx, my = cx + 46 * math.cos(a), cy + 46 * math.sin(a)
        s.ellipse(mx, my, 34, 12, fill=SOFT, stroke=INK, sw=1.2, rotate=(math.degrees(a) + 90, mx, my))
        s.ellipse(mx, my, 20, 6, fill=FIELD, stroke=INK, sw=0.9, rotate=(math.degrees(a) + 90, mx, my))
    # trabecula from capsule inward
    s.line(cx - R, cy + 30, cx - 60, cy + 24, stroke=INK, sw=2.4)
    # afferent vessels entering the convex side
    for (dx, dy) in [(-30, -R), (40, -R + 12), (-90, -R + 40)]:
        s.path(f"M {cx + dx - 34} {cy + dy - 40} q 20 26 34 40", fill="none", stroke=TEAL, sw=3.4)
        s.circle(cx + dx - 36, cy + dy - 42, 3.4, fill=TEAL, stroke="none")
    # hilum with efferent vessel + vessels
    s.path(f"M {cx + 60} {cy + R - 26} q 30 34 66 44", fill="none", stroke=TEAL, sw=4.2)
    s.ellipse(cx + 96, cy + R + 8, 22, 9, fill=FIELD, stroke=CORAL, sw=1.6, rotate=(16, cx + 96, cy + R + 8))
    # high endothelial venule in the paracortex
    hx, hy = cx - 88, cy + 96
    s.ellipse(hx, hy, 26, 14, fill=FIELD, stroke=CORAL, sw=1.6, rotate=(-28, hx, hy))
    for i in range(4):
        s.ellipse(hx - 14 + i * 9, hy - 6 + i * 4, 4.4, 8, fill=SOFT, stroke=INK, sw=0.9, rotate=(-28, hx - 14 + i * 9, hy - 6 + i * 4))
    # reticular network scribble in the medulla
    random_d = "M 400 300 l 24 -18 l 16 26 l -28 14 z M 452 320 l 20 -10 l 14 20"
    s.path(random_d, stroke="#b9c2ba", sw=1)
    s.label(cx, cy - R + 2, 150, 110, "Capsule")
    s.label(cx - 100, cy - 130, 150, 144, "Cortex")
    s.label(cx - 36, cy - 168, 150, 178, "Germinal centre (B lymphocytes)")
    s.label(cx + 30, cy + 40, 660, 120, "Paracortex (T lymphocytes)")
    s.label(cx + 46, cy + 46, 660, 154, "Medullary cord")
    s.label(cx - 46, cy - 46, 660, 188, "Medullary sinus")
    s.label(cx - 122, cy - 30, 150, 212, "Afferent lymphatic vessel", color=TEAL)
    s.label(cx + 96, cy + R + 8, 660, 222, "Efferent lymphatic vessel", color=TEAL)
    s.label(cx + 66, cy + R - 26, 660, 256, "Hilum")
    s.label(cx - R + 6, cy + 30, 150, 246, "Trabecula")
    s.label(cx - 88, cy + 96, 660, 290, "High endothelial venule", color=CORAL)
    s.label(430, 300, 660, 324, "Reticular fibre network")
    s.label(cx + 40, cy + 40, 150, 280, "Lymphatic vessels (in the sinus)")
    s.raw('<text x="26" y="590" font-family="' + FONT + '" font-size="11" fill="#7a827b">Afferent in at the convex side, efferent out at the hilum — the node is a one-way filter with B outside, T deep.</text>')
    s.title_block()
    return s


# ————————————————————————— 10 · stomach fundus —————————————————————————
@plate
def hist_stomach():
    s = Svg("Stomach fundus — gastric pits and glands", "Schematic plate · the secretory mucosa")
    X0, X1 = 210, 610
    # lumen + pits
    s.rect(X0, 96, X1 - X0, 92, fill=SOFT, stroke=INK, sw=1.6)
    for i in range(6):
        px = X0 + 30 + i * 62
        s.path(f"M {px} 96 q 8 48 0 96", fill="none", stroke=INK, sw=1.2)
        # surface mucous cells lining the pit walls
        for yy in (110, 140, 170):
            s.ellipse(px + 5, yy, 5, 7, fill=FIELD, stroke=INK, sw=0.9)
            s.ellipse(px - 5, yy + 10, 5, 7, fill=FIELD, stroke=INK, sw=0.9)
    # mucosa with glands
    s.rect(X0, 188, X1 - X0, 250, fill="#f6e7e2", stroke=INK, sw=1.6)
    for i in range(6):
        px = X0 + 30 + i * 62
        s.rect(px - 13, 190, 26, 244, rx=12, fill=FIELD, stroke=INK, sw=1.3)
        # mucous neck cells at the top
        for yy in (204, 226):
            s.ellipse(px, yy, 7, 8, fill=SOFT, stroke=INK, sw=1)
        # parietal cells (big, coral) and chief cells (dark, basal) down the gland
        for k, yy in enumerate((262, 318, 374, 430)):
            if k % 2 == 0:
                s.ellipse(px + 8, yy, 9.5, 11, fill="#fdeeea", stroke=CORAL, sw=1.4)
                s.ellipse(px - 8, yy + 26, 7.5, 9, fill="#d9dbd6", stroke=INK, sw=1.2)
            else:
                s.ellipse(px - 8, yy, 9.5, 11, fill="#d9dbd6", stroke=INK, sw=1.2)
                s.ellipse(px + 8, yy + 26, 7.5, 9, fill="#fdeeea", stroke=CORAL, sw=1.4)
        # one enteroendocrine cell
        s.ellipse(px - 8, 396, 5.5, 8, fill=CORAL, stroke="none")
    # lamina propria strips
    for i in range(5):
        s.line(X0 + 43 + i * 62, 190, X0 + 43 + i * 62, 434, stroke="#e8c9bf", sw=3)
    # muscularis mucosae
    s.rect(X0, 438, X1 - X0, 14, fill=CORAL, stroke=INK, sw=1, extra=' opacity="0.35"')
    # submucosa
    s.rect(X0, 452, X1 - X0, 70, fill="#fbf3ea", stroke=INK, sw=1.4)
    # muscle hint at the bottom
    s.rect(X0, 522, X1 - X0, 34, fill="#f2d9d2", stroke=INK, sw=1.4)
    s.label(410, 108, 150, 110, "Lumen")
    s.label(X0 + 30, 140, 150, 144, "Gastric pit")
    s.label(X0 + 92, 150, 660, 116, "Surface mucous cell")
    s.label(X0 + 30, 220, 150, 178, "Mucous neck cell")
    s.label(X0 + 30 + 8, 262, 660, 150, "Parietal cell (acid, intrinsic factor)", color=CORAL)
    s.label(X0 + 30 + 22, 318 + 26, 660, 184, "Chief cell (pepsinogen)")
    s.label(X0 + 30 - 8, 396, 660, 218, "Enteroendocrine cell", color=CORAL)
    s.label(X0 + 92, 410, 150, 212, "Gastric gland")
    s.label(X0 + 43, 300, 150, 246, "Lamina propria")
    s.label(560, 445, 660, 252, "Muscularis mucosae")
    s.label(300, 490, 150, 280, "Submucosa")
    s.label(560, 540, 660, 286, "Muscularis externa")
    s.raw('<text x="26" y="590" font-family="' + FONT + '" font-size="11" fill="#7a827b">Pits are shallow, glands are long and straight — parietal cells crowd the neck, chief cells own the base.</text>')
    s.title_block()
    return s


# ————————————————————————— 11 · aorta wall —————————————————————————
@plate
def hist_aorta():
    s = Svg("Aorta wall — tunica intima, media and adventitia", "Schematic plate · the elastic artery")
    import math
    cx, cy = 420, 300
    R_out, R_media, R_iel, R_int = 258, 218, 138, 128
    s.circle(cx, cy, R_out, fill=FIELD, stroke=INK, sw=2.2)
    s.circle(cx, cy, R_media, fill="#fdeeea", stroke=INK, sw=1.4)
    # elastic lamellae — wavy concentric rings in the media
    def wavy_ring(r):
        pts = []
        for a in range(0, 360, 6):
            rad = math.radians(a)
            rr = r + 4 * math.sin(3 * rad)
            pts.append(f"{cx + rr * math.cos(rad):.0f} {cy + rr * math.sin(rad):.0f}")
        return "M " + " L ".join(pts) + " Z"
    for i in range(6):
        s.path(wavy_ring(R_iel + 14 + i * 12), stroke="#d98a7f", sw=1.5)
    # smooth muscle nuclei between lamellae
    for i in range(10):
        a = math.radians(i * 36)
        r = R_iel + 20
        mx, my = cx + r * math.cos(a), cy + r * math.sin(a)
        s.ellipse(mx, my, 5, 13, fill=SOFT, stroke=INK, sw=1, rotate=(math.degrees(a) + 90, mx, my))
    # internal elastic lamina (wavy crisp ring) + intima
    s.circle(cx, cy, R_iel, fill=FIELD, stroke=CORAL, sw=2.6)
    s.circle(cx, cy, R_int, fill=SOFT, stroke=INK, sw=1.4)
    # endothelial nuclei around the lumen
    for i in range(16):
        a = math.radians(i * 22.5)
        s.ellipse(cx + 112 * math.cos(a), cy + 112 * math.sin(a), 4.4, 10, fill=FIELD, stroke=INK, sw=0.9, rotate=(math.degrees(a) + 90, cx + 112 * math.cos(a), cy + 112 * math.sin(a)))
    # external elastic lamina
    s.circle(cx, cy, R_media, fill="none", stroke=CORAL, sw=2.2, extra=' stroke-dasharray="10 6"')
    # adventitia — collagen bundles + vasa vasorum
    for i in range(14):
        a = math.radians(i * 25.7 + 8)
        ax, ay = cx + (R_media + 20) * math.cos(a), cy + (R_media + 20) * math.sin(a)
        s.ellipse(ax, ay, 22, 8, fill="none", stroke="#b9a893", sw=1.2, rotate=(math.degrees(a) + 60, ax, ay))
    vx, vy = cx + 180, cy + 210
    s.ellipse(vx, vy, 26, 13, fill=FIELD, stroke=TEAL, sw=1.8, rotate=(-32, vx, vy))
    s.path(f"M {vx - 22} {vy - 8} q -20 16 -34 28", fill="none", stroke=TEAL, sw=2.6)
    s.label(cx, cy - 100, 150, 110, "Lumen")
    s.label(cx + 100, cy - 30, 150, 144, "Tunica intima")
    s.label(cx + 112 * math.cos(math.radians(-45)), cy + 112 * math.sin(math.radians(-45)), 150, 178, "Endothelial nucleus")
    s.label(cx + 130, cy - 20, 660, 116, "Internal elastic lamina (wavy)")
    s.label(cx + 160, cy - 60, 660, 150, "Tunica media (smooth muscle + elastin)")
    s.label(cx + 180, cy + 40, 660, 184, "Elastic lamella")
    s.label(cx + R_iel + 20, cy + 60, 150, 212, "Smooth muscle cell")
    s.label(cx + 218, cy - 30, 150, 246, "External elastic lamina", color=CORAL)
    s.label(cx + 238, cy + 90, 660, 218, "Tunica adventitia")
    s.label(vx, vy, 660, 252, "Vasa vasorum", color=TEAL)
    s.label(cx - 200, cy + 180, 150, 280, "Collagen bundle")
    s.label(cx - 120, cy + 190, 150, 314, "Thickest media of any vessel — the aorta stores stroke volume in its elastin.")
    s.raw('<text x="26" y="590" font-family="' + FONT + '" font-size="11" fill="#7a827b">An elastic artery: the media lamellae recoil between beats — a Windkessel in tissue form.</text>')
    s.title_block()
    return s


# ————————————————————————— 12 · liver —————————————————————————
@plate
def hist_liver():
    s = Svg("Liver — hepatocyte plates and sinusoids", "Schematic plate · the classic lobule")
    import math, random
    random.seed(5)
    cx, cy = 450, 300
    # the lobule field — a soft hexagon
    hexpts = []
    for i in range(6):
        a = math.radians(60 * i - 90)
        hexpts.append((cx + 210 * math.cos(a), cy + 210 * math.sin(a)))
    d = "M " + " L ".join(f"{x:.0f} {y:.0f}" for (x, y) in hexpts) + " Z"
    s.path(d, fill=FIELD, stroke=INK, sw=2)
    # central vein
    s.circle(cx, cy, 34, fill=SOFT, stroke=INK, sw=2)
    s.circle(cx, cy, 22, fill=FIELD, stroke="#b9beb4", sw=1)
    # radiating hepatocyte cords between the vein and the periphery
    for i in range(16):
        a = math.radians(22.5 * i)
        r0, r1 = 44, 186
        steps = 5
        for k in range(steps):
            t0 = r0 + (r1 - r0) * k / steps
            t1 = r0 + (r1 - r0) * (k + 1) / steps
            w = 3.4
            x0, y0 = cx + t0 * math.cos(a) + w * math.sin(a), cy + t0 * math.sin(a) - w * math.cos(a)
            x1, y1 = cx + t1 * math.cos(a) + w * math.sin(a), cy + t1 * math.sin(a) - w * math.cos(a)
            x2, y2 = cx + t1 * math.cos(a) - w * math.sin(a), cy + t1 * math.sin(a) + w * math.cos(a)
            x3, y3 = cx + t0 * math.cos(a) - w * math.sin(a), cy + t0 * math.sin(a) + w * math.cos(a)
            d = f"M {x0:.0f} {y0:.0f} L {x1:.0f} {y1:.0f} L {x2:.0f} {y2:.0f} L {x3:.0f} {y3:.0f} Z"
            s.path(d, fill="#fdeeea", stroke=INK, sw=1.2)
            # a hepatocyte nucleus in each cord block
            nx, ny = cx + ((t0 + t1) / 2) * math.cos(a), cy + ((t0 + t1) / 2) * math.sin(a)
            s.circle(nx, ny, 2.6, fill=INK, stroke="none")
        # sinusoid line beside the cord
        sx, sy = cx + r0 * math.cos(a) - 9 * math.sin(a), cy + r0 * math.sin(a) + 9 * math.cos(a)
        ex, ey = cx + r1 * math.cos(a) - 9 * math.sin(a), cy + r1 * math.sin(a) + 9 * math.cos(a)
        s.line(sx, sy, ex, ey, stroke=TEAL, sw=2)
    # kupffer cells poking into sinusoids
    for i in (2, 7, 11):
        a = math.radians(22.5 * i)
        kx, ky = cx + 120 * math.cos(a) - 10 * math.sin(a), cy + 120 * math.sin(a) + 10 * math.cos(a)
        s.circle(kx, ky, 7, fill=CORAL, stroke="none")
    # a binucleate hepatocyte
    bn_a = math.radians(22.5 * 4)
    bnx, bny = cx + 110 * math.cos(bn_a), cy + 110 * math.sin(bn_a)
    s.circle(bnx - 3, bny, 2.6, fill=INK, stroke="none")
    s.circle(bnx + 4, bny, 2.6, fill=INK, stroke="none")
    # bile canaliculus — fine dashed line between two cords
    s.line(cx - 70, cy - 46, cx - 130, cy - 96, stroke="#8a6d1f", sw=1.4, dash="3 4")
    # portal triad at a peripheral corner
    tx, ty = cx + 176, cy - 150
    for (ox, oy, r, fill, stroke, tag) in [
        (0, 0, 26, SOFT, INK, "vein"),
        (34, -8, 12, FIELD, CORAL, "artery"),
        (6, -34, 14, FIELD, TEAL, "duct"),
    ]:
        s.circle(tx + ox, ty + oy, r, fill=fill, stroke=stroke, sw=1.6)
    s.ellipse(tx + 6, ty - 34, 10, 14, fill=FIELD, stroke=TEAL, sw=1.2)
    # glisson capsule edge at one side
    s.line(240, 96, 300, 120, stroke=INK, sw=2.4)
    s.label(cx, cy, 150, 120, "Central vein")
    s.label(cx + 90, cy - 60, 150, 154, "Hepatocyte plates (cords)")
    s.label(cx + 120, cy + 60, 660, 116, "Sinusoid", color=TEAL)
    s.label(kx if False else cx - 70, cy + 130, 150, 188, "Kupffer cell", color=CORAL)
    s.label(bnx, bny, 660, 150, "Hepatocyte (binucleate)")
    s.label(cx - 100, cy - 70, 660, 184, "Bile canaliculus")
    s.label(tx, ty, 660, 218, "Portal triad")
    s.label(tx + 34, ty - 8, 660, 252, "Hepatic artery branch", color=CORAL)
    s.label(tx + 6, ty - 34, 660, 286, "Bile duct", color=TEAL)
    s.label(tx, ty, 150, 246, "Hepatic portal vein branch")
    s.label(cx - 160, cy - 130, 150, 280, "Space of Disse (perisinusoidal)")
    s.label(260, 100, 150, 314, "Glisson capsule")
    s.label(cx + 40, cy + 150, 660, 320, "Blood flows centre-ward; bile flows periphery-ward.")
    s.raw('<text x="26" y="590" font-family="' + FONT + '" font-size="11" fill="#7a827b">The lobule reads as a wheel: the central vein is the hub, the triads sit at the rim, plates are the spokes.</text>')
    s.title_block()
    return s


def main():
    os.makedirs(OUT, exist_ok=True)
    for fn in plates:
        svg = fn()
        name = fn.__name__.replace("_", "-")
        path = os.path.join(OUT, f"{name}.svg")
        with open(path, "w", encoding="utf-8") as f:
            f.write(svg.render())
        print(f"{path}: {svg.labels} labels")


if __name__ == "__main__":
    main()
