# Map data licence

The files `*.network.json` in this folder are derived from OpenStreetMap data.

Contains information from OpenStreetMap, © OpenStreetMap contributors.
The data is made available under the Open Database Licence (ODbL) 1.0:
https://opendatacommons.org/licenses/odbl/1-0/
Attribution requirements: https://www.openstreetmap.org/copyright

These files are a derived database. They were produced from an OpenStreetMap extract by
`experiments/src/importOsm.ts`: drivable roads were selected, split at intersections, projected into local
metres and the largest connected piece was kept. If you reuse or redistribute these files, they remain under
the ODbL and the attribution above must be kept.

The source code of this repository is licensed separately.
