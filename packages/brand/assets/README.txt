OSSIE BRAND KIT
Built around the approved A1 Curious SVG.

START HERE
Open ossie-brand-kit-preview.html in a browser to browse the logo family,
character states, optional motion, and app icons. The preview is self-contained
and works without a server or external fonts. Every card can download its SVG.

The primary logo is logos/ossie-logo-horizontal.svg.
The default character is states/ossie-curious.svg.
The original, unmodified master is mascot/ossie-a1.svg.

WHAT IS INCLUDED
7 logo SVGs:
  ossie-logo-horizontal.svg
  ossie-logo-horizontal-reverse.svg
  ossie-logo-stacked.svg
  ossie-wordmark.svg
  ossie-wordmark-reverse.svg
  ossie-logo-monochrome.svg
  ossie-logo-monochrome-reverse.svg

4 icon SVGs:
  ossie-app-icon-light.svg
  ossie-app-icon-dark.svg
  ossie-app-icon-lilac.svg
  ossie-favicon.svg

8 static state SVGs:
  curious    The approved A1 expression; the default Ossie.
  welcome    A friendly greeting and more engaged gaze.
  thinking   An upward glance and thought bubbles.
  working    An attentive face with three activity dots.
  celebrate  Happy closed eyes, a delighted smile and confetti.
  wink       A playful acknowledgement.
  resting    A relaxed pause or idle moment.
  encourage  A gentle, reassuring expression.

3 optional animated SVGs:
  ossie-hello-animated.svg       Whole-character sway and greeting lines.
  ossie-thinking-animated.svg    Pulsing thought bubbles.
  ossie-celebrate-animated.svg   A small hop and floating confetti.

The motion files use CSS inside the SVG, contain no script, and include
prefers-reduced-motion rules. Static equivalents are always available.

Other files:
  png/                 App icons at 64, 128, 256 and 512 px; favicon sizes.
  icons/favicon.ico    Multisize browser favicon.
  react/Ossie.tsx      One reusable React component for all character states.
  palette.json         Palette values for design and implementation.
  ossie-tokens.css     Matching colour tokens for surrounding interface styles.
  ossie-logo-sheet.png / ossie-state-sheet.png    Visual overviews.

23 production SVG assets total: 7 logos + 4 icons + 8 states + 3 motion + 1 master.
The extra logo-sheet SVG is a presentation sheet, not a production logo asset.

LOGO USE
Use the primary horizontal logo for headers and normal brand placements.
Use the stacked version where a centred vertical composition is more suitable.
The wordmark-only version is useful in tighter spaces. Its letters are original
vector paths, so no font installation or font download is required.

The full-colour reverse logo has cream lettering and a cream contrast tile
behind the unchanged mascot. The one-colour versions use transparent facial
cutouts and omit internal shading. These are deliberate logo variants.

Keep the logo's aspect ratio. Leave clear space around the artwork; avoid
cropping the raised arm. For very small navigation sizes, use the icon or
wordmark rather than shrinking the full horizontal arrangement excessively.

The portrait favicon is intentionally cropped to A1's head. The main app tiles
retain the complete mascot. The dark tile adds a fine cream keyline for contrast.

CHARACTER USE
All state and motion files share viewBox="0 0 560 600" and the same mascot
placement. Switching states therefore does not change the image's layout box.
The Curious state preserves the approved A1 artwork. Other states keep the same
body, colours, arm overlaps and seven suction dots while changing expression.

These detailed states work best as illustrations at roughly 128 px and above;
check your actual placement. Use the portrait favicon for tiny browser icons.
Where a state communicates progress or a result, include clear accompanying
text rather than relying on the expression alone.

PLAIN HTML
Copy the relevant folders into your application's public asset directory.
For example, place them under public/ossie/:

  <img src="/ossie/logos/ossie-logo-horizontal.svg"
       alt="Ossie" width="240" />

  <img src="/ossie/states/ossie-curious.svg"
       alt="" width="160" height="171" />

  <link rel="icon" type="image/svg+xml" href="/ossie/icons/ossie-favicon.svg" />
  <link rel="icon" href="/ossie/icons/favicon.ico" sizes="any" />

REACT
Copy states/ and animated/ to public/ossie/, then put react/Ossie.tsx into your
shared UI/components directory. This component uses only React and the provided
SVG files; it introduces no animation or UI-library dependency.

  import { Ossie } from "./components/Ossie";

  <Ossie />
  <Ossie state="welcome" size={180} />
  <Ossie state="thinking" size={160} animated label="Finding suggestions" />
  <Ossie state="celebrate" size={200} animated label="All done" />

Motion is opt-in. It is available for curious (Hello), thinking and celebrate;
other states use their static file. Omit label for decorative artwork or when
adjacent text already gives the same meaning. assetBase defaults to /ossie.

SVG EDITING AND THEMING
The production SVGs are genuine vector paths, fills, gradients and masks, with
no embedded bitmap, script or font-dependent text. Named data-part groups make
the facial details and accents identifiable for future edits.

SVGs loaded through an HTML img element are isolated from their host page's
CSS. The included palette tokens style your surrounding interface; they do not
automatically recolour the standalone SVG files. Use the supplied light/reverse
variants, or deliberately edit a copy of the SVG palette if needed.

Each file uses its own ID prefix. Loading assets as img elements also isolates
IDs between repeated instances. If you later inline the same SVG more than
once, assign instance-specific IDs and update their references (for example
with React useId). The included Ossie component avoids that issue by using img.

VERIFICATION
All production SVGs were parsed, checked for valid references and rendered for
visual review. The static Curious mascot renders identically to the approved
A1 at the tested native size. The other states retain the exact body silhouette
and suction details. The optional animation CSS and reduced-motion rules were
structurally checked; live browser playback could not be verified in this
execution environment. The original A1 source was not overwritten.
