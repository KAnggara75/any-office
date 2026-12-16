package office

import _ "embed"

//go:embed index.html
var IndexHTML []byte

//go:embed assets/scandi-wood/build/atlas.png
var AtlasPNG []byte

//go:embed assets/scandi-wood/build/atlas.json
var AtlasJSON []byte
