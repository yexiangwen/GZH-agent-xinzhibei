import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.jsx";
import "./styles.css";
import "./pages.css";
import "./responsive.css";
import "./material-library-updates.css";
import "./creation-ui.css";
import "./login-ui.css";

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

import "./template-workshop.css";

import './article-editing.css';
