# PAILA

> **हरेक पाइला, नयाँ संसार।**  
> *Every step opens a new world.*

PAILA is an Android-first step-tracking prototype built with React Native, Expo, TypeScript, and a small native Android bridge. It turns a daily walking goal into a calm, motivating personal trail—without requiring an account or sending the user’s movement data to a server.

This repository currently represents **PAILA V1: the step-tracking foundation**. Further game-world, social, and multiplayer development is intentionally paused while the core step tracker is tested in real daily use.

## Download the test APK

The current Android test build can be downloaded from Expo:

**[Download PAILA APK](https://expo.dev/accounts/kale_dai/projects/stepquest/builds/01edaba8-019a-41f1-9d6b-dfd0b774369d)**

Open the link on an Android phone, download the APK, and install it. Android may ask you to allow installation from your browser or file manager.

> This is an internal Android test build, not a Play Store release.

## What works in V1

- Live step counting from the phone’s hardware step sensor
- Physical Activity permission flow for Android
- Optional background tracking through an Android foreground service
- Persistent background notification while tracking is active
- Daily step goal selection: 5,000, 8,000, or 10,000 steps
- Daily progress, estimated distance, and estimated active-time display
- Daily XP, quests, milestones, streaks, and local history as motivation layers
- Progress saved locally, including the user profile and chosen goal
- Timed local reminder notifications while background tracking is enabled
- Works without a user account and does not need a laptop once the APK is installed

## How step tracking works

PAILA uses Android's hardware step counter when the phone exposes one. That sensor reports a cumulative count, so the native tracking layer stores a baseline and calculates the steps taken for the current day.

The app also handles practical cases such as:

- A new calendar day starting
- Pausing and resuming tracking
- Closing and reopening the app
- Phone reboot handling when Android allows the tracking service to restart
- Sensor values resetting after a reboot

Background updates can arrive in small batches. That is normal Android battery behavior: the phone may delay an update for a short time, but the service reads the hardware count again when it runs.

## Privacy

PAILA V1 is designed as a local-first prototype.

- No sign-in is required.
- No cloud database is used.
- No location route or GPS trail is collected.
- Step totals, profile settings, rewards, and history stay on the device.
- Sharing is optional and uses Android’s normal share menu.

## Important testing notes

Step tracking depends on the phone's hardware sensor and the manufacturer’s battery controls. For the most reliable test:

1. Allow **Physical activity** permission when PAILA asks.
2. Allow notifications so Android can show the active tracking notification.
3. Enable background tracking inside PAILA.
4. In phone battery settings, avoid restricting PAILA if the device is aggressively stopping background apps.
5. Walk with the phone naturally. Sharp hand movements can be interpreted differently across phones because the sensor is supplied by the device manufacturer.

PAILA estimates distance and active time from steps. They are useful progress estimates, not medical or fitness measurements.

## Technology

| Layer | Used for |
| --- | --- |
| React Native + Expo | Main mobile interface |
| TypeScript | Safer application code |
| Kotlin | Native Android step-sensor and background-service bridge |
| Android foreground service | Continuous step tracking with a visible system notification |
| SharedPreferences | Local profile, daily baseline, rewards, and history storage |
| Expo Application Services (EAS) | Cloud-generated Android APK builds |

The project deliberately keeps dependencies small. Core tracking uses Android and React Native capabilities rather than adding a large third-party tracking framework.

## Run locally

### Requirements

- Node.js LTS
- npm
- Android phone with USB debugging enabled, or Expo Go/development build during development
- An Expo account for cloud APK builds

### Start the development server

```bash
npm install
npm run start -- --dev-client
```

Connect a compatible development build of PAILA to the same network or through USB debugging, then open the project from Metro.

### Create a standalone Android APK

```bash
npx eas-cli build --platform android --profile preview
```

A **preview** build embeds the JavaScript bundle inside the APK. It does not require `npm run start`, Metro, or a connected laptop after installation.

## Project status and roadmap

### Completed foundation

- [x] Android project setup
- [x] Live sensor-based step counting
- [x] Physical Activity permission handling
- [x] Persistent daily totals
- [x] Background tracking and visible notification
- [x] Local reminders
- [x] Personalized daily goals and local progress
- [x] First standalone APK build

### Paused for real-world testing

- [ ] Validate tracking accuracy across normal walking, phone lock, and app switching
- [ ] Monitor battery usage and Android background behavior
- [ ] Verify daily rollover and reboot behavior over several days

### Planned after tracker validation

- [ ] Expand the adventure world and visual progression
- [ ] More character customization and collectible design
- [ ] Optional accounts, friends, and real leaderboards
- [ ] Cloud backup and multi-device sync
- [ ] Play Store release preparation

## Current limitations

- Android only for this test release.
- Requires a device that exposes a compatible hardware step counter.
- Background behavior varies by Android manufacturer and battery settings.
- The APK is for testing, not a medical, clinical, or activity-coaching product.
- Social features and leaderboards are not included yet because they require a secure account and backend system.

## Feedback

The most valuable feedback right now is simple:

- Does the step count rise during normal walking?
- Does it continue after the screen locks or after switching apps?
- Does it survive reopening the app?
- Does it reset correctly on the next day?
- Is the background notification clear and useful?

PAILA is being built one reliable step at a time.
