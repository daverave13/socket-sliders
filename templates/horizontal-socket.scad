socketDiameter = 15; // expected parameter, outer diameter of socket
holeDiameter = socketDiameter + .75; // accounting for smooth clearance
sliderWidth = holeDiameter + 2 ;  // total thickness

assert(socketDiameter > 0, "socketDiameter must be greater than 0");
assert(socketDiameter <= 27.3, "socketDiameter must be less than or equal to 27.3");

socketLength = 66; // expected parameter, length of socket when laid on side
holeLength = min(socketLength + 3, 70.5);

assert(socketLength < 67, "socketLength must be less than 67");
assert(socketLength > 0, "socketLength must be greater than 0");

// Which geometry to output: "all", or "body" / "label" on their own so the
// two can be exported as separate parts (and printed in different colours).
part = "all";
assert(part == "all" || part == "body" || part == "label", "part must be \"all\", \"body\" or \"label\"");

// label parameters, user EITHER labelNumerator/Denominator OR labelMetric
labelPosition = "bottom";
labelNumerator = 7; // expected parameter (required for imperial)
labelDenominator = 16; // expected parameter (required for imperial)
labelMetric = undef; // expected parameter (required for metric)
labelStyle = "styled"; // "styled" uses DXF geometry, "plain" uses text()
labelText = ""; // text content for plain style

assert(labelPosition == "top" || labelPosition == "bottom", "labelPosition must be \"top\" or \"bottom\"");

function isLabelMetric() = 
    !is_undef(labelMetric);
 
function isLabelImperial() =
    !is_undef(labelNumerator) &&
    !is_undef(labelDenominator);

assert(
    isLabelMetric() || isLabelImperial(), "Missing parameters: EITHER labelMetric OR labelNumerator and labelDenominator must be provided");
assert(
    !(isLabelMetric() && isLabelImperial()), "Extra parameters: label parameters for both metric and imperial labels has been provided. EITHER labelMetric OR labelNumerator and labelDenominator must be provided");
    
labelFile = isLabelMetric() ? str(labelMetric, "mm_bold.dxf") : str(labelNumerator, "_over_", labelDenominator, "_bold.dxf"); 

// shape controls
// Sized for the double-wide (2x) rails: the vertical profile + 41.9mm (the 2x
// channel is 0.1mm narrower than 1x + one Gridfinity unit).
// Label-side-up profile: the top overhang is a 45-degree flare (no flat
// ledge) so the slider prints with the raised label facing up.
H = 11.6;           // total height (label sits on top at z = H)
topL = 82.78;       // width of the top face
bottomL = 79.78;    // width of the base
neckHalf = 37.9046; // half-width of the narrow neck the rail grips
topLipH = 2.6464;   // vertical wall below the top face
flareRun = 3.4854;  // 45-degree flare from the neck out to the top lip
botWallH = 1.2464;  // vertical wall at the base
botChamfer = 1.9854; // 45-degree chamfer from the base in to the neck

$fn = 128;

// Hole position in the cross-section (YZ plane)
hole_y = H + 1;
hole_z = sliderWidth/2;     

hole_len = topL;

// Where the socket trough starts along the slider; leaves the label's end free
holeStart = labelPosition == "top" ? 6.5 : 8.5;

module silhouette_2d() {
  cx = topL/2;
  halfBottom = bottomL/2;
  flareBottom = H - topLipH - flareRun;
  polygon(points=[
    [0, H],
    [topL, H],
    [topL, H - topLipH],
    [cx + neckHalf, flareBottom],
    [cx + neckHalf, botWallH + botChamfer],
    [cx + halfBottom, botWallH],
    [cx + halfBottom, 0],
    [cx - halfBottom, 0],
    [cx - halfBottom, botWallH],
    [cx - neckHalf, botWallH + botChamfer],
    [cx - neckHalf, flareBottom],
    [0, H - topLipH]
  ]);
}

module body() {
  linear_extrude(height=sliderWidth)
    silhouette_2d();
}

module hole_through_length() {
  translate([holeStart, hole_y, hole_z])
    rotate([0, 90, 0])
      cylinder(h=holeLength, d=holeDiameter, center=false);
}

module model() {
  // cut hole through model
  difference() {
    body();
    hole_through_length();
  }
}

// Make Y become Z (so "height" is up)
if (part != "label")
    rotate([90, 0, 90])
        model();

// ---- Label ----
// Placement rules live in label-layout.scad (shared with the web preview).
include <label-layout.scad>

labelPath = str("./labels/", labelFile);
isPlain = labelStyle == "plain";
plainText = isLabelMetric() ? str(labelMetric, "mm") : labelText;
plainSize = isLabelMetric() ? PLAIN_SIZE_METRIC : PLAIN_SIZE_IMPERIAL;

labelBox = isPlain
    ? plain_label_box(plainText, plainSize)
    : styled_label_box(isLabelMetric() ? str(labelMetric, "mm") : str(labelNumerator, "_over_", labelDenominator));
labelScale = isPlain ? 1 : isLabelMetric() ? STYLED_SCALE_METRIC : STYLED_SCALE_IMPERIAL_HORIZONTAL;

// Top surface is sliderWidth (X) by topL (Y); the trough runs from holeStart
labelLayout = horizontal_label_layout(labelBox, labelScale, sliderWidth, topL, holeStart, holeLength, labelPosition);

if (part != "body")
    placed_label(labelLayout, labelBox, H, labelStyle, labelPath, plainText, plainSize);
