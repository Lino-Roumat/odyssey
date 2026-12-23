# What Odyssey is made from

Odyssey is based on Mozilla's open source code. **Odyssey is not officially associated with Mozilla or its products.**

| Part | Made by | Licence | Source |
| --- | --- | --- | --- |
| The engine (Gecko) and the parts of Firefox around it | Mozilla and its contributors | [Mozilla Public License 2.0](https://www.mozilla.org/MPL/2.0/) and the licences shown at `about:license` in the browser | The exact version is named in [engine/engine.json](https://github.com/Lino-Roumat/odyssey/blob/main/engine/engine.json) |
| uBlock Origin, the ad blocker | Raymond Hill and its contributors | [GNU General Public License 3](https://www.gnu.org/licenses/gpl-3.0.html) | https://github.com/gorhill/uBlock |
| The fonts Inter and Host Grotesk | Their authors | [SIL Open Font License 1.1](https://openfontlicense.org/) | https://github.com/rsms/inter and https://github.com/Element-Type/HostGrotesk |

What Odyssey changes in Mozilla's files is in [scripts/build.mjs](https://github.com/Lino-Roumat/odyssey/blob/main/scripts/build.mjs), `src/brand` and `src/prefs.js`. uBlock Origin is not changed.
