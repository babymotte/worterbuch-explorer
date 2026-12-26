import * as React from "react";
import Box from "@mui/material/Box";
import Drawer from "@mui/material/Drawer";
import List from "@mui/material/List";
import ListItem from "@mui/material/ListItem";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import DarkModeIcon from "@mui/icons-material/DarkMode";
import LightModeIcon from "@mui/icons-material/LightMode";
import Switch from "@mui/material/Switch";
import { useDarkMode } from "./Theme";
import AboutDialog from "./AboutDialog";
import { errorMessage } from "./errorMessage";
import { toApiUrl } from "./apiUrl";
import Button from "@mui/material/Button";
import DownloadIcon from "@mui/icons-material/Download";
import UploadIcon from "@mui/icons-material/Upload";
import { styled } from "@mui/material/styles";
import axios from "axios";
import InfoIcon from "@mui/icons-material/Info";
import CookieIcon from "@mui/icons-material/Cookie";
import MemoryIcon from "@mui/icons-material/Memory";
import { Typography } from "@mui/material";

const DrawerContext = React.createContext();

export function useDrawer() {
  return React.useContext(DrawerContext);
}

export default function SettingsDrawer({
  children,
  wbAddress,
  clientID,
  showSnackbar,
}) {
  const [open, setOpen] = React.useState(false);
  const [aboutOpen, setAboutOpen] = React.useState(false);

  const closeDrawer = (e, reason) => {
    if (reason === "backdropClick" || reason === "escapeKeyDown") {
      setOpen(false);
    }
  };

  const { darkMode, setDarkMode } = useDarkMode();

  // const { keepaliveTimeout, setKeepaliveTimeout } = useServers();

  const { authtoken, address } = wbAddress;

  const apiUrl = address ? toApiUrl(address) : null;

  const DrawerList = (
    <Box sx={{ width: 350 }} role="presentation" onClick={closeDrawer}>
      <List>
        <ListItem divider>
          <Typography>{clientID}</Typography>
        </ListItem>
        <ListItem divider>
          <ListItemIcon>
            {darkMode ? <DarkModeIcon /> : <LightModeIcon />}
          </ListItemIcon>
          <ListItemText>Dark Mode</ListItemText>
          <Switch
            defaultChecked={darkMode}
            onChange={(e) => setDarkMode(e.target.checked)}
            onClick={(e) => e.stopPropagation()}
          />
        </ListItem>
        {apiUrl ? (
          <ImpExpDump
            apiUrl={apiUrl}
            authtoken={authtoken}
            closeDrawer={() => setOpen(false)}
            showSnackbar={showSnackbar}
          />
        ) : null}
        <ListItem disablePadding>
          <ListItemButton
            onClick={() => {
              setOpen(false);
              setAboutOpen(true);
            }}
          >
            <ListItemIcon>
              <InfoIcon />
            </ListItemIcon>
            <ListItemText>About</ListItemText>
          </ListItemButton>
        </ListItem>
      </List>
    </Box>
  );

  return (
    <DrawerContext.Provider value={[setOpen, open]}>
      {children}
      <Drawer open={open} onClose={closeDrawer}>
        {DrawerList}
      </Drawer>
      <AboutDialog open={aboutOpen} onClose={() => setAboutOpen(false)} />
    </DrawerContext.Provider>
  );
}

const VisuallyHiddenInput = styled("input")({
  clip: "rect(0 0 0 0)",
  clipPath: "inset(50%)",
  height: 1,
  overflow: "hidden",
  position: "absolute",
  bottom: 0,
  left: 0,
  whiteSpace: "nowrap",
  width: 1,
});

function ImpExpDump({ apiUrl, authtoken, closeDrawer, showSnackbar }) {
  const upload = (event) => {
    handleFileUpload(event.target.files, apiUrl, authtoken)
      .then(() => showSnackbar("success", "Import complete"))
      .catch((err) =>
        showSnackbar("error", `Import failed: ${errorMessage(err)}`),
      );
    closeDrawer();
  };

  return (
    <>
      <ListItem>
        <ListItemIcon>
          <UploadIcon />
        </ListItemIcon>
        <ListItemText sx={{ minWidth: "40%", maxWidth: "40%" }}>
          Import
        </ListItemText>
        <Button
          sx={{ flexGrow: 1 }}
          component="label"
          role={undefined}
          variant="contained"
          // tabIndex={-1}
        >
          Upload
          <VisuallyHiddenInput
            type="file"
            accept=".json.gz"
            onChange={upload}
          />
        </Button>
      </ListItem>

      <ListItem divider>
        <ListItemIcon>
          <DownloadIcon />
        </ListItemIcon>
        <ListItemText sx={{ minWidth: "40%", maxWidth: "40%" }}>
          Export
        </ListItemText>
        <Button
          sx={{ flexGrow: 1 }}
          href={`${apiUrl}/export`}
          target="_blank"
          rel="noopener noreferrer"
          variant="contained"
          color="primary"
          onClick={(e) => {
            e.stopPropagation();
            closeDrawer();
          }}
        >
          Download
        </Button>
      </ListItem>

      <ListItem>
        <ListItemIcon>
          <MemoryIcon />
        </ListItemIcon>
        <ListItemText sx={{ minWidth: "40%", maxWidth: "40%" }}>
          Memory Profile
        </ListItemText>
        <Button
          sx={{ flexGrow: 1 }}
          href={`${apiUrl}/debug/flamegraph/live`}
          target="_blank"
          rel="noopener noreferrer"
          variant="contained"
          color="primary"
          onClick={(e) => {
            e.stopPropagation();
            closeDrawer();
          }}
        >
          View
        </Button>
      </ListItem>

      <ListItem divider>
        <ListItemIcon>
          <DownloadIcon />
        </ListItemIcon>
        <ListItemText sx={{ minWidth: "40%", maxWidth: "40%" }}>
          Memory Profile
        </ListItemText>
        <Button
          sx={{ flexGrow: 1 }}
          href={`${apiUrl}/debug/heap/live`}
          target="_blank"
          rel="noopener noreferrer"
          variant="contained"
          color="primary"
          onClick={(e) => {
            e.stopPropagation();
            closeDrawer();
          }}
        >
          Download
        </Button>
      </ListItem>

      <ListItem divider>
        <ListItemIcon>
          <CookieIcon />
        </ListItemIcon>
        <ListItemText sx={{ minWidth: "40%", maxWidth: "40%" }}>
          JWT Cookie
        </ListItemText>
        <JwtCookieButton apiUrl={apiUrl} authtoken={authtoken} />
      </ListItem>
    </>
  );
}

function JwtCookieButton({ apiUrl, authtoken }) {
  // TODO change to CLEAR when cookie is already set

  const [status, setStatus] = React.useState();
  const [error, setError] = React.useState();

  const setCookie = () => {
    axios
      .post(`${apiUrl}/login`, null, {
        headers: { Authorization: `Bearer ${authtoken}` },
        withCredentials: true,
      })
      .then(setStatus)
      .catch(setError);
  };

  return (
    <Button
      sx={{ flexGrow: 1 }}
      variant="contained"
      color="primary"
      onClick={(e) => {
        setCookie();
        e.stopPropagation();
        e.preventDefault();
      }}
    >
      {status ? "Clear" : error ? "Error" : "Set"}
    </Button>
  );
}

async function handleFileUpload(files, apiUrl, authtoken) {
  const file = files[0];
  if (!file) {
    throw new Error("No file selected");
  }
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  return new Promise((res, rej) => {
    axios
      .post(`${apiUrl}/import`, bytes, {
        headers: { Authorization: `Bearer ${authtoken}` },
      })
      .then(res)
      .catch(rej);
  });
}
