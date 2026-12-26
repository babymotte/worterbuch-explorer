import {
  Button,
  Divider,
  FormControl,
  Grid,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import ServerList from "./ServerList";
import StatusIndicator from "./StatusIndicator";
import pkg from "../../package.json";
import React from "react";
import EditIcon from "@mui/icons-material/Edit";
import { useServers } from "./ServerManagement";
import ConfigButton from "./ConfigButton";

function sameServer(a, b) {
  return (
    a.scheme === b.scheme &&
    a.endpoints.join() === b.endpoints.join() &&
    (a.authToken || null) === (b.authToken || null)
  );
}

export default function ServerEditPanel({ setEditing }) {
  const schemes = ["ws", "wss"];

  const [scheme, setScheme] = React.useState("ws");
  const [endpointsText, setEndpointsText] = React.useState("");
  const [authToken, setAuthToken] = React.useState("");
  // The known server being edited, or null when adding a new one. This is the
  // server itself, since its index changes when other servers are removed.
  const [editedServer, setEditedServer] = React.useState(null);

  const { addServer, updateServer, serverAlreadyExists, knownServers } =
    useServers();

  const endpoints = endpointsText
    .split(",")
    .map((it) => it.trim())
    .filter((it) => it);
  const server = { scheme, endpoints, authToken: authToken || null };

  const [alreadyExists, existingIndex] = serverAlreadyExists(server);
  const editedIndex = knownServers.indexOf(editedServer);
  const editing = editedIndex >= 0;
  const conflict = editing && alreadyExists && existingIndex !== editedIndex;
  const updateIndex = editing ? editedIndex : existingIndex;
  const error =
    conflict || (!editing && alreadyExists) ? "Server already exists" : "";

  const fillEditMask = (server) => {
    setScheme(server.scheme);
    setEndpointsText(server.endpoints.join(", "));
    setAuthToken(server.authToken || "");
    setEditedServer(server);
  };
  const clearEditMask = () => {
    setScheme("ws");
    setEndpointsText("");
    setAuthToken("");
    setEditedServer(null);
  };

  const addNewServer = () => {
    addServer(server);
  };
  const updateExistingServer = () => {
    if (!sameServer(server, knownServers[updateIndex])) {
      updateServer(updateIndex, server);
    }
    clearEditMask();
  };

  const applyButton =
    editing || alreadyExists ? (
      <Button
        sx={{ height: "100%" }}
        variant="contained"
        onClick={updateExistingServer}
        disabled={conflict || endpoints.length === 0}
      >
        Update
      </Button>
    ) : (
      <Button
        sx={{ height: "100%" }}
        variant="contained"
        onClick={addNewServer}
        disabled={endpoints.length === 0}
      >
        Add
      </Button>
    );

  return (
    <Stack alignItems="flex-start">
      <ServerList sx={{ width: "100%" }} fillEditMask={fillEditMask} />
      <Divider flexItem orientation="horizontal" />
      <Grid container columnGap={2} paddingTop={2}>
        <Grid item container xs columnGap={2}>
          <Grid item>
            <Stack direction="row" spacing={2} alignItems="center">
              {/* <ThemeSwitch /> */}

              <Stack direction="row" spacing={1} alignItems="center">
                <ConfigButton />
                <Typography>
                  Wörterbuch&nbsp;Explorer&nbsp;v{pkg.version}
                </Typography>
              </Stack>
            </Stack>
          </Grid>
          <Grid item xs>
            <Stack
              direction="row"
              spacing={2}
              justifyContent="flex-end"
              sx={{ height: "100%", width: "100%" }}
            >
              <StatusIndicator />
            </Stack>
          </Grid>
          <Grid item>
            <Stack
              direction="row"
              spacing={2}
              sx={{ height: "100%", width: "100%" }}
            >
              <Stack direction="row" spacing={0.5} sx={{ flexGrow: 1 }}>
                <FormControl>
                  <InputLabel id="scheme-select-label">Scheme</InputLabel>
                  <Tooltip title={error}>
                    <Select
                      size="small"
                      labelId="scheme-select-label"
                      value={scheme}
                      label="Scheme"
                      onChange={(e) => {
                        setScheme(e.target.value);
                      }}
                      sx={{ width: "6em" }}
                    >
                      {schemes.map((s, i) => (
                        <MenuItem key={i} value={s}>
                          {s}
                        </MenuItem>
                      ))}
                    </Select>
                  </Tooltip>
                </FormControl>
                <Stack justifyContent="center">
                  <Typography>://</Typography>
                </Stack>
                <Tooltip title={error}>
                  <TextField
                    size="small"
                    label="Endpoints"
                    placeholder="host[:port] [,host2[:port2], …]"
                    variant="outlined"
                    value={endpointsText}
                    onChange={(e) => setEndpointsText(e.target.value)}
                    sx={{ flexGrow: 1 }}
                  />
                </Tooltip>
              </Stack>
              <TextField
                size="small"
                label="Auth Token"
                variant="outlined"
                sx={{ flexGrow: 1 }}
                value={authToken}
                onChange={(e) => setAuthToken(e.target.value)}
                // type="password"
              />
              {applyButton}
              {editing && (
                <Button
                  sx={{ height: "100%" }}
                  variant="outlined"
                  onClick={clearEditMask}
                >
                  Cancel
                </Button>
              )}
            </Stack>
          </Grid>
        </Grid>
        <Grid item md={2} lg={1}>
          <Button
            sx={{ width: "100%", height: "100%" }}
            variant="contained"
            selected
            color="primary"
            startIcon={<EditIcon />}
            onClick={() => setEditing(false)}
          >
            Done
          </Button>
        </Grid>
      </Grid>
    </Stack>
  );
}
