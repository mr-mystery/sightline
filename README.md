# Sightline

A browser-based practice lab for coarse webcam direction estimates. Explore how calibration and timing affect a review queue. All questions are original. This project is independent of College Board and Bluebook.

**[Open Sightline](https://mr-mystery.github.io/sightline/)**

Use this with a consenting volunteer in a practice setting. Do not use it during an actual exam or to make disciplinary decisions. A direction estimate cannot identify what someone saw, establish intent or demonstrate cheating.

## Quick start

**Without a camera** — Choose **Try sample**. The synthetic 45-second replay starts paused at 30 seconds. Open **View alert** for the three linked visits and a three-second lead-in. In **Scoring rules**, change the side hold to 5 seconds and rescore. The original card stays in the proctor inbox. The simulation drops from eight to four total points, below the five-point alert.

**With a camera** — Use a recent desktop Chrome or Edge browser. Choose **Start camera**, review the optional settings, then **Enable camera**. Allow the browser camera prompt. Use a front-facing camera, even light and a stable device. An internet connection is needed for the first model load.

1. Fit your whole face inside the preview. Let the five moving dots guide your eyes across the actual browser window. The corners are ordinary reading positions.
2. On each additional prompt, press Space or **Capture**, look at the requested position for about three seconds, then look back. Place paper and the optional calculator where you normally use them. Make side targets distinct from the edge of the display. The last center check tests for drift.
3. Review any directions that were too close to separate. They won't score. Choose **Use calibration**. You can recalibrate if you move your seat, resize the window or tilt the screen.
4. Start a session in Developer, or choose **Math practice** and **Start practice**. In Developer, the ring uses your left and right. Compare head rotation and eye direction. Toggle face boxes, mesh or the direction ring. Math practice hides the estimates. Its answer choices do not affect points.
5. Choose **Stop & replay**. Select an event, scrub, or play at 0.5×, 1× or 2×. Use **Proctor** for the local review queue. Mark a card as expected, tracking error or unclear. Reset what-if changes with **Original** in the scoring dialog.
6. **Delete session** clears the recording and notes. Reloading also clears them. Switching away from the browser tab releases the camera and ends an active session. A session stops after five minutes.

## How the experiment works

The app uses a MediaPipe Face Landmarker in a dedicated worker. It processes one fresh frame at a time and skips stale frames. Head rotation and both irises are compared with the person's own calibration examples. The ring shows estimates in eight directions. A separate lip movement trace is based on recent changes in mouth opening. The app never records audio or infers speech.

| Condition | Default review points |
| --- | ---: |
| Screen, straight ahead, paper or calculator | 0 |
| Down without a distinct side match, upper diagonals, uncertain frames, lip motion | 0 |
| Up for four continuous seconds | +1 |
| Side or lower diagonal outside the calibrated work zones for 2.5 seconds | +2 |
| Three separate visits of at least one second each to the same side sector within 30 seconds | +3 |

The episode detector uses elapsed time. A stable direction takes 300 ms to register. Returning to a permitted position for 750 ms rearms a visit. A hold award is limited to once per visit. Using a group of repeated visits consumes that group. A hold and repetition can both contribute to a single card. A blink, a tracking gap or a stalled input cannot complete a partial hold. Points expire 60 seconds after each award. A crossing of five points creates a card, with a 30-second cooldown. These thresholds are adjustable demo settings.

## Data and limitations

- The page requests camera permission only when you enable it. A synthetic sample works without permission. No account, microphone, face identification, analytics service or remote proctor connection is configured by the app.
- Original alerts, timestamps, question numbers, landmarks, settings and notes are tab-local, in memory. Saved landmarks can be sensitive. By default, the replay reconstructs the face mesh. The optional visual replay stores timestamped silent JPEG frames. Alert photos are separately opt-in. Both use a shared 48 MiB image budget. Once full, subsequent replay uses landmarks. The images can include the room. Use the camera alone in a private setting.
- No session content is committed to GitHub, transmitted to a proctor or saved in local storage. GitHub Pages, jsDelivr and Google serve static downloads and can receive request metadata. The model loader checks SHA-256 digests for the JavaScript, WebAssembly and model bytes. The worker receives verified bytes, denies non-blob fetches and inherits a restrictive page content security policy. See the [MediaPipe privacy notice](https://github.com/google-ai-edge/mediapipe/blob/e41c6b6251f5a469f031e876ccd7d287568b0e2b/mediapipe/tasks/web/vision/README.md#privacy-notice).
- These are coarse estimates. Looking toward the paper position does not prove paper is present. Eyeglasses, glare, occlusion, camera angle and natural posture can change the result. Missing or multiple detected faces suppress scoring, but a second face may be missed or detected late. In testing, a transition from one to two faces took an additional frame. The detector is not a guarantee against capturing a bystander.
- The software has been checked with scripted movements and a fixed test image passed through the real model. Those checks establish software behavior only. Accuracy and false-alert rates on people have not been measured.

## Development and GitHub Pages

No build step or npm installation is required. From this directory run `python3 -m http.server 8080 --bind 127.0.0.1` and open [localhost](http://127.0.0.1:8080/). Opening the HTML file directly will not work. For GitHub Pages, deploy the root of the main branch over HTTPS. All application paths are relative.

Run `node --test tests/*.test.js` with Node 22 or later. The tests cover scoring windows, timing, returns, dropped frames, overlap with work areas, synthetic calibration, replay and disposal. For a human evaluation, use independent prompts after calibration. Report accuracy by zone, percentage uncertain, false cards per ten minutes of ordinary work, and detection delay for deliberately repeated turns.

## Sources and attribution

- [Google AI Edge MediaPipe](https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker?tab=Web), [npm release 1.5.0](https://www.npmjs.com/package/@mediapipe/tasks-vision/v/1.5.0) and [Face Landmarker float16 model version 1](https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task). The runtime and model are fetched on demand. See [vision.js](vision.js) for exact paths and integrity pins.
- [geometry.js](geometry.js) adapts the [canonical mesh](https://github.com/google-ai-edge/mediapipe/blob/e41c6b6251f5a469f031e876ccd7d287568b0e2b/mediapipe/modules/face_geometry/data/canonical_face_model.obj) by The MediaPipe Authors. Coordinates were rounded for the preview, triangle indices converted to zero-based values and texture coordinates omitted. The [upstream license](MEDIAPIPE-LICENSE.txt) accompanies the adapted data.
