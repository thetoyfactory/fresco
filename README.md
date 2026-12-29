# Fresco TV

A Tizen web app for the Samsung Frame TV. It's just a hello world for now.

```
config.xml     Tizen app manifest (package id FrscoTV001)
index.html     entry page (1920x1080)
css/style.css
js/main.js     remote key handling (Back exits the app)
icon.png       512x423 launcher icon
```

## Preview in a browser

```sh
npx serve .     # open http://localhost:3000
```

## Load it onto the TV

### 1. Install the tooling (one time)
1. Install **Tizen Studio** (the CLI version is enough): https://developer.tizen.org/development/tizen-studio/download
2. Open **Package Manager** (`~/tizen-studio/package-manager/package-manager.app`):
   - Main SDK: install the **Tizen SDK tools** and a **TV** platform (6.0 or newer)
   - Extension SDK: install **Samsung Certificate Extension** and **TV Extensions**
3. Add the CLI to your PATH:
   ```sh
   export PATH="$HOME/tizen-studio/tools:$HOME/tizen-studio/tools/ide/bin:$PATH"
   ```

### 2. Put the TV in Developer Mode
1. Find your Mac's IP: `ipconfig getifaddr en0`
2. On the TV, open **Apps**, scroll to the bottom and open **App Settings**, then enter `1 2 3 4 5`.
   The Frame remote has no number keys: press its **123** button (on some remotes, four coloured dots) to open an on-screen number pad. You can also use the remote in the SmartThings phone app, or plug a USB keyboard into the TV.
3. Turn **Developer mode ON**, enter your Mac's IP as the Host PC IP, and restart the TV. Hold the power button until it fully reboots.
4. Find the TV's IP under Settings → General → Network → Network Status.

### 3. Connect
```sh
sdb connect <TV_IP>
sdb devices                     # note the device name, e.g. QE55LS03...
```

### 4. Create a Samsung certificate (one time)
A Samsung TV only installs apps signed with a **Samsung** certificate that lists the TV's DUID. A plain Tizen certificate won't work.
1. Open Tizen Studio → **Tools → Certificate Manager → +** → choose **Samsung** → **TV**.
2. Sign in with your Samsung account. When it asks for the DUID, use "Connected device" (the TV must be connected via `sdb`).
3. Name the profile, e.g. `fresco`.

### 5. Build, install, run
```sh
./deploy.sh
```
This builds the app, signs it with the `SamsungProfile` certificate, installs it on the TV at `192.168.1.138` and launches it. To change either, set them when you run it: `TV_IP=… CERT=… ./deploy.sh`. The app also shows up in the TV's Apps list.

Things to know:
- The TV won't install a `.wgt` file with a space in its name. `deploy.sh` renames it to `FrescoTV.wgt`.
- If `sdb connect` fails even though the TV is on, the `sdb` process on the Mac is stuck. Run `sdb kill-server; pkill -f 'sdb fork-server'` and connect again. `deploy.sh` does this for you.
- The certificate only works on this TV (device ID `ZPCO5IKJ4G4ZS`) and expires on 2027-12-28.

### Debugging
Tizen Studio: right-click the project → **Debug As → Tizen Web Application** to open Chrome DevTools on the TV.
CLI: `sdb shell 0 debug FrscoTV001.FrescoTV` prints a port. Run `sdb forward tcp:<port> tcp:<port>`, then open `chrome://inspect`.
