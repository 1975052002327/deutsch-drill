Source prototype, not a runnable APK. Requires Python and Node on a build machine with internet.
1. pip install 'pronunciada>=1.3.2'
2. python prepare.py
3. npm install
4. npm run build
5. Host dist/ on HTTPS; open in Android Chrome. Microphone requires secure context.
The target generator and npm package were not available in the authoring environment. Build and actual scoring remain untested. Vite/WASM asset handling may require adjustment according to the installed package. Review upstream NOTICE for model/data licences before distribution. Three initial drills. No simulated scoring.
