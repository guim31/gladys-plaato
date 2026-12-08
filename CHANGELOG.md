# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.0.0] - 2026-12-08

### Added

- Plaato Keg and Plaato Airlock through a local Open Plaato Keg server (the Plaato cloud closed in
  November 2025).
- Keg: beer left in percent and liters, last pour, temperature, "keg almost empty" with a configurable
  level, leak, beer style and ABV. Gallons, ounces and °F converted; weight mode shown in liters.
- Airlock: bubbles per minute, bubbles counted, temperature (unit sent by the airlock configurable).
- Scene triggers "keg almost empty" and "fermentation finished", scene action "read a keg" with a
  ready-made sentence.
- Dashboard widget listing the kegs and airlocks with their alerts.
- "Test the connection" action; English, French, German and Spanish.

[Unreleased]: https://github.com/guim31/gladys-plaato/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/guim31/gladys-plaato/releases/tag/v1.0.0
