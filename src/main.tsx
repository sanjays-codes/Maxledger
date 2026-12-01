import React, { useEffect, useState } from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import GoogleAuth from "./components/GoogleAuth";
import WelcomeScreen from "./components/WelcomeScreen";
import ErrorBoundary from "./components/ErrorBoundary";
import AppLockGate from "./components/AppLockGate";
import { Preferences } from "@capacitor/preferences";
import { INTRO_TUTORIAL_ID, requestHelp } from "./services/helpLaunch";
import { auth, onAuthStateChanged } from "./services/supabase";
import { startCrashReporting } from "./services/crashReporting";
import "@fontsource-variable/inter";
import "./styles/tokens.css";
import "./styles/typography.css";
import "./styles/motion.css";
import "./styles.css";
import "./styles/premium-ui.css";
import "./styles/ux-upgrade.css";
import "./styles/home-polish.css";
import "./styles/pending-polish.css";
import "./styles/analytics-polish.css";
import "./styles/cash-ui-polish.css";
import "./styles/budget-polish.css";
import "./styles/category-polish.css";
import "./styles/settings-polish.css";
import "./styles/recurring.css";
import "./styles/help.css";
import "./styles/welcome-polish.css";
import "./styles/emoji-polish.css";

void startCrashReporting();

function Root() {
  const [user, setUser] = useState<typeof auth.currentUser>(null);
  const [checking, setChecking] = useState(true);
  const [showWelcome, setShowWelcome] = useState(false);

  useEffect(() => {
    return onAuthStateChanged(auth, currentUser => {
      setUser(currentUser);
      setChecking(false);
    });
  }, []);

  // Show the welcome screen once per account on each device.
  useEffect(() => {
    if (!user) {
      setShowWelcome(false);
      return;
    }

    let cancelled = false;
    const key = `maxledger_welcomed_${user.uid}`;

    Preferences.get({ key })
      .then(({ value }) => {
        if (!cancelled) setShowWelcome(!value);
      })
      .catch(() => {
        if (!cancelled) setShowWelcome(false);
      });

    return () => {
      cancelled = true;
    };
  }, [user]);

  function dismissWelcome() {
    setShowWelcome(false);

    if (user) {
      void Preferences.set({
        key: `maxledger_welcomed_${user.uid}`,
        value: "1"
      }).catch(() => undefined);
    }
  }

  // Start Tutorial closes the welcome screen, then opens the first lesson.
  function startTutorial() {
    dismissWelcome();
    requestHelp(INTRO_TUTORIAL_ID);
  }

  if (checking) {
    return <main className="app-shell"><h2>Checking sign-in...</h2></main>;
  }

  if (!user) {
    return <GoogleAuth />;
  }

  const isNewAccount =
    Boolean(user.metadata?.creationTime) &&
    user.metadata.creationTime === user.metadata.lastSignInTime;

  return (
    <>
      <App />
      {showWelcome && (
        <WelcomeScreen
          displayName={user.displayName || ""}
          email={user.email || ""}
          isNewAccount={isNewAccount}
          onContinue={dismissWelcome}
          onStartTutorial={startTutorial}
          onSkip={dismissWelcome}
        />
      )}
    </>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ErrorBoundary scope="app">
      <AppLockGate>
        <Root />
      </AppLockGate>
    </ErrorBoundary>
  </React.StrictMode>
);
