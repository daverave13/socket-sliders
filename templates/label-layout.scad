// Shared label layout for the socket slider templates.
//
// Labels are placed from their real bounding box (not hand-tuned offsets) and
// shrunk when they would not fit, so they always stay on the top surface and
// clear of the socket hole.
//
// KEEP IN SYNC with apps/socketSlidersWeb/app/lib/label-layout.ts, which
// implements the same rules for the generator preview.

include <labels/label_bounds.scad> // LABEL_BOUNDS (generated: pnpm build:labels)

LABEL_DEPTH = 0.6;          // extrusion height of the label
LABEL_MARGIN = 1.0;         // min gap between label and the slider's outer edges
LABEL_HOLE_CLEARANCE = 0.6; // min gap between label and the socket hole

// Default scale of the styled (DXF) labels, before shrink-to-fit
STYLED_SCALE_METRIC = 0.8;
STYLED_SCALE_IMPERIAL_VERTICAL = 0.5;
STYLED_SCALE_IMPERIAL_HORIZONTAL = 0.4;

// Default size of plain text() labels, before shrink-to-fit
PLAIN_FONT = "Liberation Sans:style=Bold";
PLAIN_SIZE_METRIC = 5;
PLAIN_SIZE_IMPERIAL = 4;

// Liberation Sans Bold metrics. OpenSCAD's text(size=s) uses an em of
// TEXT_EM * s; advances are in 1/2048 em.
TEXT_EM = 1.3563;
function _char_advance(c) = c == "m" ? 1821 : c == "/" ? 569 : 1139;
function _text_advance(txt, i = 0) =
    i >= len(txt) ? 0 : _char_advance(txt[i]) + _text_advance(txt, i + 1);

// Ink bounding box [minX, minY, width, height] of a label at scale 1,
// relative to the label's own origin.
function styled_label_box(key) =
    let (i = search([key], LABEL_BOUNDS)[0])
    assert(!is_list(i) && !is_undef(i), str("No bounds for label \"", key, "\". Run: pnpm build:labels"))
    LABEL_BOUNDS[i][1];

function plain_label_box(txt, size) =
    [0.06 * size, 0, TEXT_EM * size * _text_advance(txt) / 2048 - 0.1 * size, 0.97 * size];

// Largest scale at which a w x h box tucked into a corner of the vertical
// slider's top surface (W wide, L long, hole of radius r in the middle) stays
// LABEL_HOLE_CLEARANCE away from the hole.
function _vertical_hole_scale(w, h, W, L, r) =
    let (
        R = r + LABEL_HOLE_CLEARANCE,
        a = W / 2 - LABEL_MARGIN,
        b = L / 2 - LABEL_MARGIN,
        sFlat = (b - R) / h, // box stays entirely beyond the end of the hole
        q = w * w + h * h,
        p = a * w + b * h,
        disc = p * p - q * (a * a + b * b - R * R)
    )
    (LABEL_MARGIN + sFlat * w >= W / 2 || disc < 0)
        ? sFlat
        : min((p - sqrt(disc)) / q, a / w); // box corner touches the hole's clearance circle

// Vertical slider. position: "topLeft" | "bottomLeft"
// Returns [scale, x, y]: scale and min corner of the label's ink box on the
// top surface (x across the slider width, y along its length).
function vertical_label_layout(box, s0, W, L, r, position) =
    let (
        w = box[2],
        h = box[3],
        s = max(0.01, min(s0, (W - 2 * LABEL_MARGIN) / w, _vertical_hole_scale(w, h, W, L, r))),
        y = position == "topLeft" ? L - LABEL_MARGIN - s * h : LABEL_MARGIN
    )
    [s, LABEL_MARGIN, y];

// Horizontal slider. position: "top" | "bottom"
// holeStart/holeLength: extent of the socket trough along the slider length.
HORIZONTAL_LABEL_ZONE = 8.5; // label is centred in an end strip this long
function horizontal_label_layout(box, s0, W, L, holeStart, holeLength, position) =
    let (
        w = box[2],
        h = box[3],
        zone = position == "top" ? L - holeStart - holeLength : holeStart,
        s = max(0.01, min(s0, (W - 2 * LABEL_MARGIN) / w, (zone - LABEL_MARGIN - LABEL_HOLE_CLEARANCE) / h)),
        gap = max(LABEL_MARGIN, (min(zone, HORIZONTAL_LABEL_ZONE) - s * h) / 2),
        y = position == "top" ? L - gap - s * h : gap
    )
    [s, (W - s * w) / 2, y];

// Renders the label with its ink box's min corner at layout [x, y] on the
// surface at height z.
module placed_label(layout, box, z, style, dxfPath, txt, size) {
    s = layout[0];
    translate([layout[1] - s * box[0], layout[2] - s * box[1], z])
        linear_extrude(height = LABEL_DEPTH)
            scale(s)
                if (style == "plain")
                    text(txt, size = size, halign = "left", valign = "baseline", font = PLAIN_FONT);
                else
                    import(dxfPath);
}
