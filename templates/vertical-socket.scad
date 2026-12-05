socketDiameter = 24; // This should be the only param required
holeDiameter = socketDiameter + .75; // accounting for smooth clearance
sliderWidth = holeDiameter + 2 ;  // thickness (extrusion depth)

assert(socketDiameter > 0, "socketDiameter must be > 0");
assert(socketDiameter <= 28, "socketDiamter must be less than or equal to 28");

// Which geometry to output: "all", or "body" / "label" on their own so the
// two can be exported as separate parts (and printed in different colours).
part = "all";
assert(part == "all" || part == "body" || part == "label", "part must be \"all\", \"body\" or \"label\"");

// label parameters, user EITHER labelNumerator/Denominator OR labelMetric
labelPosition = "topLeft";
labelNumerator = undef; // expected parameter (required for imperial)
labelDenominator = undef; // expected parameter (required for imperial)
labelMetric = 13; // expected parameter (required for metric)
labelStyle = "styled"; // "styled" uses DXF geometry, "plain" uses text()
labelText = ""; // text content for plain style

// Label positions supported: topLeft, bottomLeft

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
// Label-side-up profile: the top overhang is a 45-degree flare (no flat
// ledge) so the slider prints with the raised label facing up.
H = 11.6;           // total height (label sits on top at z = H)
topL = 40.88;       // width of the top face
bottomL = 37.88;    // width of the base
neckHalf = 16.9546; // half-width of the narrow neck the rail grips
topLipH = 2.6464;   // vertical wall below the top face
flareRun = 3.4854;  // 45-degree flare from the neck out to the top lip
botWallH = 1.2464;  // vertical wall at the base
botChamfer = 1.9854; // 45-degree chamfer from the base in to the neck

$fn = 128;

// Hole position in the cross-section (YZ plane)
hole_y = H + 1;
hole_z = sliderWidth/2;     

hole_len = topL;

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
  // Cylinder default axis is Z. Rotate so axis becomes X.
  // Then place it so it starts at the chosen end.
  x0 = holeDiameter>neckHalf*2 ? 20.75 : holeDiameter/2 + 6.5
    ;

  translate([topL/2, hole_y, hole_z])
    rotate([90, 90, 0])
      cylinder(h=hole_len, d=holeDiameter, center=false);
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

assert(labelPosition == "topLeft" || labelPosition == "bottomLeft", "labelPosition must be \"topLeft\" or \"bottomLeft\"");

labelPath = str("./labels/", labelFile);
isPlain = labelStyle == "plain";
plainText = isLabelMetric() ? str(labelMetric, "mm") : labelText;
plainSize = isLabelMetric() ? PLAIN_SIZE_METRIC : PLAIN_SIZE_IMPERIAL;

labelBox = isPlain
    ? plain_label_box(plainText, plainSize)
    : styled_label_box(isLabelMetric() ? str(labelMetric, "mm") : str(labelNumerator, "_over_", labelDenominator));
labelScale = isPlain ? 1 : isLabelMetric() ? STYLED_SCALE_METRIC : STYLED_SCALE_IMPERIAL_VERTICAL;

// Top surface is sliderWidth (X) by topL (Y) with the hole in the middle
labelLayout = vertical_label_layout(labelBox, labelScale, sliderWidth, topL, holeDiameter / 2, labelPosition);

if (part != "body")
    placed_label(labelLayout, labelBox, H, labelStyle, labelPath, plainText, plainSize);
