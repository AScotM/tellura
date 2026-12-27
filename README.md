# Tellura

Tellura is a small, static Earth observatory in the visual spirit of Lunara.
It combines real scientific data with approximate, browser-calculated solar
geometry. Dark astronomical styling, local assets, and readable source files
make it easy to host and modify.

## Features

- NASA DSCOVR EPIC natural-color Earth photographs with capture timestamps
  and a browsable image gallery.
- Earth–Sun distance, approximate orbital speed, light travel time,
  subsolar coordinates, geometric solar elevation, and daylight duration.
- Equirectangular world map with a computed day/night boundary, selected
  city, and actual USGS earthquake positions.
- USGS earthquake records from the 24-hour or 7-day M 2.5+ feed, with
  magnitude filters, counts and source links.
- NOAA estimated planetary K-index with recent three-hour observations.
- Open-Meteo modeled current weather for eight predefined cities.
  Vilnius is the default; no location permissions are requested.
- Independent refresh requests, request timeouts, UTC timestamps, and
  clearly identified bundled or last-retrieved data when a service fails.

## Run locally

All production files are static. No Node.js runtime, database, build tool,
API key, PHP, or Python backend is required.

From this directory:

```bash
python3 -m http.server 8080
```

Open <http://localhost:8080/>. Serve over HTTP(S), rather than opening
`index.html` through a `file://` URL, because browser modules and local JSON
use HTTP requests.

## Apache / Fedora

For an existing Apache HTTP Server installation:

```bash
sudo mkdir -p /var/www/html/tellura
sudo cp -a index.html assets LICENSE /var/www/html/tellura/
sudo restorecon -RFv /var/www/html/tellura
```

Open `http://localhost/tellura/`, or the corresponding address of the
host. Standard Apache static-file configuration is sufficient. The
application does not need write access to its directory, privileged access,
an SELinux exception, or a server-side network proxy.

Use HTTPS for a remotely exposed deployment. The browser connects directly
to the public data services, so it needs internet access to refresh them.

## Source layout

```text
index.html             Page structure
assets/style.css       Observatory styling and responsive layout
assets/earth.js        Solar model and data normalization
assets/app.js          Map, charts, gallery, feeds and interactions
assets/data/           Local geographical data and dated feed snapshots
assets/images/         NASA EPIC archive images
assets/vendor/         Locally vendored Bootstrap CSS and license
tests/earth.test.js     Dependency-free unit tests
```

## Tests

With Node.js 20 or newer:

```bash
node --test
```

Tests cover solar declination, orbital estimates, the subsolar point and
antipode, geometric daylight, UTC parsing, NASA metadata and image files,
USGS filtering, NOAA Kp parsing, and modeled weather data.

## Data sources and accuracy

| Source | Used for |
| --- | --- |
| [NASA EPIC](https://epic.gsfc.nasa.gov/about) / [API](https://epic.gsfc.nasa.gov/about/api) | Natural-color DSCOVR images and capture metadata |
| [USGS GeoJSON feeds](https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php) | M 2.5+ earthquake locations and magnitudes |
| [NOAA Space Weather Prediction Center](https://www.spaceweather.gov/products/planetary-k-index) | Estimated planetary K-index |
| [Open-Meteo](https://open-meteo.com/en/docs) | Modeled current atmospheric conditions |
| [Natural Earth](https://www.naturalearthdata.com/) | Public-domain 1:110m land geometry |

Data retrieval is independent of the solar model. Solar values are approximate:
they use a low-order solar ephemeris and a geometric horizon, not atmospheric
refraction, local terrain, or measurement-based sunrise and sunset times.
The map's terminator is softly shaded for readability. It is not intended for
navigation, scientific precision, earthquake alerts, or operational weather
and space-weather forecasting.

NASA photographs show the Earth at their **capture time**, not necessarily
the current instant or the same view as the daylight map. The bundled
images were captured on 23 December 2026. Other initial feed snapshots were
retrieved on 27 December 2026; original observation/feed times are preserved.
The snapshots do not update until a live feed is reachable.

The USGS window refers to the source feed's own generation time. The
predefined M 2.5+ feeds do not represent every earthquake worldwide. For
geomagnetic activity, Kp values are planetary estimates, not local aurora
predictions. Open-Meteo values are model-based and not direct local
instrument observations. If weather retrieval fails for a city other than
Vilnius and no successful data for it is already held in memory, the fields
remain unavailable rather than showing another city's data.

The page refreshes its data every ten minutes while visible; solar geometry
is updated once a minute and the UTC clock once a second. Feed availability,
freshness, quotas and provider policies may change.

Open-Meteo's free API is intended for noncommercial use; review its
[current terms](https://open-meteo.com/en/terms) before commercial deployment.
Credit and attribution are shown in the interface. No third-party
service is represented as endorsing Tellura.

## License

Tellura's original source code is licensed under the GNU General Public
License, version 3 (GPL-3.0-only). See [LICENSE](LICENSE).

The bundled Bootstrap 5.3.3 CSS is MIT-licensed; see
[its license](assets/vendor/bootstrap-LICENSE.txt).
Natural Earth data is public domain; see [terms of use](https://www.naturalearthdata.com/about/terms-of-use/).
NASA/NOAA DSCOVR EPIC imagery and metadata retain their source attribution.
See [NASA media usage guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/).
USGS, NOAA, and Open-Meteo feed snapshots retain their respective source terms.
