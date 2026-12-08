# Plaato (Open Plaato Keg)

## Overview

This integration brings your **Plaato Keg** scales and **Plaato Airlock**
fermentation sensors into Gladys: beer left, last pour, keg temperature, leak,
bubbles per minute and fermentation temperature.

Plaato stopped making its homebrewing devices and **shut down its cloud in
November 2025**: the old Plaato app and its auth tokens no longer work. The
devices keep working with **Open Plaato Keg**, a free server you run on your
own network, which speaks the protocol of the devices. This integration reads
that server: everything stays on your local network.

> Developed without the hardware: feedback welcome. The integration was
> tested against the API of Open Plaato Keg as documented and coded, not
> against a real keg or airlock.

## Requirements

- Gladys 5.2.0 or later.
- An [Open Plaato Keg](https://github.com/DarkJaeger/open-plaato-keg) server
  (version 0.1.9x or later recommended), reachable from Gladys.
- Your kegs and airlocks pointed to that server (see below).

## Installing the server

1. Run the server, for instance with Docker:
   `docker run -d -p 1234:1234 -p 8085:8085 ghcr.io/darkjaeger/open-plaato-keg:latest`
   (add a volume for its database, see its documentation).
2. Reset each keg or airlock (the yellow reset key, or a magnet), connect to
   its `PLAATO-XXXXX` Wi-Fi network and open `http://192.168.4.1`.
3. Enter your Wi-Fi network (2.4 GHz only), an **auth token** of 32
   characters (digits and letters a-f, one per device: it becomes its id),
   the address of the server as **host** and `1234` as **port**.
4. Open the web interface of the server (`http://<server>:8085`): the device
   shows up within a minute. Give it a label there if you like.

## Configuration

In the **Configuration** tab of the integration:

- **Server address**: the address of the web interface of the server, e.g.
  `http://192.168.1.20:8085`. Behind a reverse proxy with a password, use
  `https://user:password@host`.
- **Refresh interval**: 30 seconds to 5 minutes (1 minute by default).
- **Temperature unit in Gladys**: Celsius or Fahrenheit; the temperatures are
  converted.
- **Unit sent by the airlocks**: the airlock does not tell its unit. Choose
  the one set in the Plaato app before the cloud closed (Celsius by default).
- **Keg almost empty below**: the level of the "Keg almost empty" feature.
- **Language of the names and messages**: the names of the new devices and
  the sentence of the scene action.

Then press **Test the connection**: it shows the version of the server and
how many kegs and airlocks it knows. Add the devices in the **Discover** tab.

## Devices

**Plaato Keg** (one device per keg):

| Feature          | Meaning                                                   |
| ---------------- | --------------------------------------------------------- |
| Beer left (%)    | Share of the keg left                                     |
| Beer left        | Liters left                                               |
| Last pour        | Liters of the last pour                                   |
| Temperature      | Keg temperature                                           |
| Keg almost empty | "Low" when the beer left is at the level or below         |
| Leak             | Leak detected by the keg                                  |
| Beer             | Beer style and ABV set on the server, e.g. "IPA · 5.25 %" |

Gladys knows the liter but neither the gallon nor the kilogram: gallons and
ounces are converted to liters. In **weight mode**, the keg weighs the beer and
one kilogram is shown as one liter (a beer weighs 1.00 to 1.02 kg per liter).

**Plaato Airlock** (one device per airlock):

| Feature            | Meaning                                       |
| ------------------ | --------------------------------------------- |
| Bubbles per minute | Fermentation activity, computed by the server |
| Bubbles counted    | Bubbles counted since the airlock was set up  |
| Temperature        | Temperature measured by the airlock           |

A keg that loses its connection to the server publishes nothing until it
comes back, so that an old value never looks recent.

## Widget

The **Plaato** widget lists the kegs and airlocks added to Gladys, with the
name you gave them: the beer, the liters left and the temperature of each keg,
with a badge for the share left (orange at the level), a leak or a keg
offline; the bubbles per minute and the temperature of each airlock, with a
"Fermenting" badge. The widget settings can hide the kegs or the airlocks.

## Scene triggers

- **Plaato: keg almost empty**: once when the beer left of the keg falls to
  the chosen level (5 to 30 %); armed again when the keg is refilled 10 points
  above it. Variables: the percentage and the liters left, the beer.
- **Plaato: fermentation finished**: the airlock bubbled at twice the chosen
  level or more (1 to 10 bubbles per minute), then stayed below it for two
  hours. Once per fermentation. Variables: the bubbles per minute, the
  temperature.

## Scene action

**Plaato: read a keg** reads a keg (30 seconds old at most) and hands its
figures to the next steps: the percentage and the liters left, the last pour,
the temperature, the beer, and a ready-made sentence such as "Il reste 3,8 L
d’IPA (12 %)." in the language of the configuration. It fails when the keg is
offline or the server does not answer.

## Scene examples

- When **Plaato: keg almost empty** at 10 %, send yourself a message: "Time to
  brew!".
- When **Plaato: fermentation finished**, send a message to cold crash and
  bottle.
- Every Friday at 6 pm, **Plaato: read a keg**, then send the summary
  sentence.

## Troubleshooting

- **"The Open Plaato Keg server does not answer"**: check the address and the
  port (8085 by default, the web interface, not 1234) and that the server runs.
  Gladys and the server must be on the same network, or the port reachable.
- **"This address is not an Open Plaato Keg server"**: the address answers, but
  not with the API of the server (another application, a login page).
- **A device is missing**: it must appear in the web interface of the server
  first. Then press **Scan** in the Discover tab.
- **No values**: a device publishes its values once added in Gladys. For more
  details, set `LOG_LEVEL=debug` and read the logs of the integration.

## Limits

- The estimated gravity and ABV of the airlock came from the Plaato cloud:
  the device does not measure them, and they are gone with the cloud.
- The integration only reads: it does not tare, calibrate nor change the
  units of a keg (use the web interface of the server).
- With Open Plaato Keg versions without the list of connected kegs, a keg
  that went offline keeps showing its last values.
- The server does not tell when an airlock stopped sending: its last values
  stay shown, and a fermentation that ends while the integration restarts
  fires no trigger.
- Not affiliated with Plaato nor with the Open Plaato Keg project.
