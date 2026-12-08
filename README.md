# Plaato (Open Plaato Keg) for Gladys Assistant

A [Gladys Assistant](https://gladysassistant.com) integration for the **Plaato Keg** scales and the
**Plaato Airlock** fermentation sensors, through a local
[Open Plaato Keg](https://github.com/DarkJaeger/open-plaato-keg) server.

Plaato stopped making its homebrewing devices and shut its cloud down in November 2025: the Blynk API
(`plaato.blynk.cc`) and the auth tokens of the Plaato app are gone. Open Plaato Keg is the free,
community server the devices now connect to on your own network; this integration reads its HTTP API.

For the former Plaato cloud (Blynk), see [prohand/gladys-plaato](https://github.com/prohand/gladys-plaato).

> **Developed without the hardware: feedback welcome.** It was tested against the Open Plaato Keg API as
> documented and coded (routes, JSON, units), not against a real keg or airlock.

## Features

- **Kegs**: beer left (percent and liters), last pour, temperature, "keg almost empty" (configurable
  level), leak, beer style and ABV. Gallons, ounces and °F are converted; in weight mode one kilogram of
  beer is shown as one liter.
- **Airlocks**: bubbles per minute, bubbles counted, temperature.
- **Scene triggers**: keg almost empty (5 to 30 %), fermentation finished (activity below a level for two
  hours after an active fermentation).
- **Scene action**: read a keg, with a ready-made sentence ("Il reste 3,8 L d’IPA (12 %).").
- **Dashboard widget**: every keg and airlock added to Gladys, with alerts.
- Four languages (English, French, German, Spanish).

## Requirements

- Gladys 5.2.0 or later.
- An Open Plaato Keg server reachable from Gladys (0.1.9x or later recommended: older versions have no
  airlocks and no list of connected kegs), with your devices pointed to it.

## Installation

In Gladys: **Integrations → Install from GitHub**, then the address of this repository:
`https://github.com/guim31/gladys-plaato`. In its **Configuration** tab, enter the address of the
server (e.g. `http://192.168.1.20:8085`) and press **Test the connection**; then add the kegs and
airlocks in the **Discover** tab. The [documentation](docs/en.md) explains how to set up the server and
the devices.

## How it works

The container reads `GET /api/kegs`, `/api/kegs/connected` and `/api/airlocks` at the chosen interval
(30 seconds to 5 minutes) by its own timer, and publishes only the values that changed (an unchanged one
every 6 hours). A keg the server lists as disconnected publishes nothing. Only the devices added to
Gladys are published. The server address may carry credentials for a reverse proxy
(`https://user:password@host`): they travel in an `Authorization` header and never reach the logs.

## Limits

- Read only: tare, calibration and units stay in the web interface of the server.
- No estimated gravity nor ABV for the airlock: they were computed by the Plaato cloud.
- Gladys has no gallon, kilogram nor pound unit: amounts are shown in liters.

## Development

```bash
npm ci
npm run format:check
npm run lint
npm test
```

The tests run against the fake Gladys of the SDK (`@gladysassistant/integration-sdk/testing`) and a fake
Open Plaato Keg server following its router (`test/helpers/fakeServer.js`): kegs in metric, weight and US
modes, a generic airlock, an older server without the newer routes, server down, timeout, HTTP errors and
non-JSON answers. They never touch the network. `test/gladys-rules.test.js` checks every device against
the feature table of the Gladys core.

Releases are made by the **Release** workflow (Actions → Release), which bumps the versions, rolls
[`CHANGELOG.md`](CHANGELOG.md), tags and builds the multi-arch image to `ghcr.io/guim31/gladys-plaato`.

> Prefer the terminal? A hand-pushed `vX.Y.Z` tag triggers the same build and GitHub Release, but does not
> touch the files: bump `version` in `package.json` and in `gladys-assistant-integration.json` (with the
> `docker_image` tag) and commit it **before** tagging.

## Credits

- [Open Plaato Keg](https://github.com/DarkJaeger/open-plaato-keg) (WTFPL), by sklopivo and DarkJaeger,
  for the reverse-engineered protocol, the server and its API, from which the fixtures are taken.
- [pyplaato](https://github.com/JohNan/pyplaato) (MIT), by Johan Nenzén, and the Home Assistant Plaato
  integration (Apache-2.0), for the meaning of the virtual pins and units.
- The Plaato logo (from [home-assistant/brands](https://github.com/home-assistant/brands)) is a trademark
  of Plaato AS, used on the cover to name the supported devices.

Not affiliated with Plaato nor with the Open Plaato Keg project.

## License

Apache-2.0
