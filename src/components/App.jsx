import * as React from "react";
import TopicTree from "./TopicTree";
import SortedMap from "collections/sorted-map";
import BottomPanel from "./BottomPanel";
import { useToUrls, useServers } from "./ServerManagement";
import Theme from "./Theme";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Divider,
  Snackbar,
  Stack,
  Typography,
  useTheme,
} from "@mui/material";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import SetPanel from "./SetPanel";
import { EditContext } from "./EditButton";
import Subscription from "./Subscription";
import Worterbuch from "./Worterbuch";
import { connect } from "worterbuch-js";
import SettingsDrawer from "./SettingsDrawer";
import { errorMessage } from "./errorMessage";
import LockPanel from "./LockPanel";
import {
  storeConnectedAddress,
  useSortAddresses,
} from "./lastConnectedAddresses";

const STATES = {
  SWITCHING_SERVER: "SWITCHING_SERVER",
  SWITCHING_SERVER_CLOSING: "SWITCHING_SERVER_CLOSING",
  SWITCHING_SERVER_CLOSED: "SWITCHING_SERVER_CLOSED",
  NO_SERVER_SELECTED: "NO_SERVER_SELECTED",
  CONNECTING: "CONNECTING",
  ERROR: "ERROR",
  CONNECTED: "CONNECTED",
  DISCONNECTED: "DISCONNECTED",
  RECONNECTING: "RECONNECTING",
};

function transitionValid(stateRef, newState) {
  const oldState = stateRef.current;
  if (newState === STATES.SWITCHING_SERVER) {
    return true;
  }
  if (newState === STATES.SWITCHING_SERVER_CLOSING) {
    return oldState === STATES.SWITCHING_SERVER;
  }
  if (newState === STATES.SWITCHING_SERVER_CLOSED) {
    return (
      oldState === STATES.SWITCHING_SERVER ||
      oldState === STATES.SWITCHING_SERVER_CLOSING
    );
  }
  if (newState === STATES.CONNECTING) {
    return (
      oldState === STATES.SWITCHING_SERVER ||
      oldState === STATES.RECONNECTING ||
      oldState === STATES.SWITCHING_SERVER_CLOSED
    );
  }
  if (newState === STATES.NO_SERVER_SELECTED) {
    return (
      oldState === STATES.SWITCHING_SERVER ||
      oldState === STATES.SWITCHING_SERVER_CLOSED
    );
  }
  if (newState === STATES.ERROR) {
    return oldState === STATES.CONNECTING || oldState === STATES.CONNECTED;
  }
  if (newState === STATES.CONNECTED) {
    return oldState === STATES.CONNECTING;
  }
  if (newState === STATES.DISCONNECTED) {
    return oldState === STATES.CONNECTED || STATES.CONNECTING;
  }
  if (newState === STATES.RECONNECTING) {
    return oldState === STATES.DISCONNECTED || oldState === STATES.ERROR;
  }
}

export default function App() {
  const reconnectTimeoutRef = React.useRef();
  const { selectedServer, knownServers, setConnectionStatus } = useServers();
  const server = knownServers[selectedServer];
  const [url, authtoken] = useToUrls(server);
  const sortedUrls = useSortAddresses(url, server);
  // Identifies what we are connected to. The index of the selected server is not
  // sufficient, since it can refer to a different server after an edit or removal.
  const serverKey = server
    ? JSON.stringify([server.scheme, server.endpoints, server.authToken])
    : null;

  const [snackbarOpen, setSnackbarOpen] = React.useState(false);
  const [snackbarSeverity, setSnackbarSeverity] = React.useState("error");
  const [snackbarMessage, setSnackbarMessage] = React.useState(null);
  const handleSnackbarClose = React.useCallback((event, reason) => {
    if (reason === "clickaway") {
      return;
    }
    setSnackbarOpen(false);
  }, []);
  const showSnackbar = React.useCallback((severity, message) => {
    setSnackbarSeverity(severity);
    setSnackbarMessage(message);
    setSnackbarOpen(true);
  }, []);

  const dataRef = React.useRef(new SortedMap());
  const [data, setData] = React.useState(new SortedMap());
  const clearData = React.useCallback(() => {
    dataRef.current = new SortedMap();
    setData(dataRef.current);
  }, []);

  const stateRef = React.useRef(STATES.STARTED);
  const [state, setState] = React.useState(stateRef.current);
  const transitionState = React.useCallback(
    (newState, status) => {
      if (transitionValid(stateRef, newState)) {
        console.log(stateRef.current, "=>", newState);
        stateRef.current = newState;
        setState(newState);
        if (status) {
          setConnectionStatus(status);
        }
      }
    },
    [setConnectionStatus],
  );

  const [wb, setWb] = React.useState();
  const wbRef = React.useRef();
  React.useEffect(() => {
    if (wb === null) {
      if (stateRef.current === STATES.SWITCHING_SERVER_CLOSING) {
        transitionState(STATES.SWITCHING_SERVER_CLOSED, {
          status: "warning",
          message: "Connection closed",
        });
      } else {
        transitionState(STATES.DISCONNECTED, {
          status: "error",
          message: "Disconnected from server",
        });
      }
    }
  }, [transitionState, wb]);

  const subscriptionTidRef = React.useRef();
  const unsubscribe = React.useCallback(
    (subscribed) => {
      if (wb && subscriptionTidRef.current) {
        wb.unsubscribe(subscriptionTidRef.current);
        subscriptionTidRef.current = null;
      }
      if (subscribed) {
        subscribed(false);
      }
      clearData();
    },
    [clearData, wb],
  );
  const subscribe = React.useCallback(
    (requestPattern, subscribed, onFailed) => {
      unsubscribe(subscribed);
      clearData();
      if (wb) {
        const subscription = wb.pSubscribe(
          requestPattern,
          ({ keyValuePairs, deleted }) => {
            if (stateRef.current === STATES.CONNECTED) {
              if (keyValuePairs) {
                mergeKeyValuePairs(keyValuePairs, dataRef.current);
              }
              if (deleted) {
                removeKeyValuePairs(deleted, dataRef.current);
              }
              setData(new SortedMap(dataRef.current));
            }
          },
          true,
          false,
        );
        const { transactionId } = subscription;
        subscriptionTidRef.current = transactionId;
        subscription.catch((err) => {
          showSnackbar(
            "error",
            `Could not subscribe to "${requestPattern}": ${errorMessage(err)}`,
          );
          if (subscriptionTidRef.current === transactionId) {
            subscriptionTidRef.current = null;
            if (onFailed) {
              onFailed();
            }
            if (subscribed) {
              subscribed(false);
            }
          }
        });
        if (subscribed) {
          subscribed(true);
        }
      } else {
        if (subscribed) {
          subscribed(false);
        }
      }
    },
    [clearData, showSnackbar, unsubscribe, wb],
  );

  React.useEffect(() => {
    transitionState(STATES.SWITCHING_SERVER);
  }, [serverKey, transitionState]);

  React.useEffect(() => {
    if (state === STATES.SWITCHING_SERVER) {
      if (wbRef.current) {
        wbRef.current.close();
        transitionState(STATES.SWITCHING_SERVER_CLOSING, {
          status: "warning",
          message: "Closing connection",
        });
      } else {
        if (!url) {
          transitionState(STATES.NO_SERVER_SELECTED, {
            status: "warning",
            message: "No server selected",
          });
          return;
        }

        transitionState(STATES.CONNECTING, {
          status: "warning",
          message: "Connecting to server …",
        });
      }
      subscriptionTidRef.current = null;
    }

    if (state === STATES.SWITCHING_SERVER_CLOSED) {
      if (!url) {
        transitionState(STATES.NO_SERVER_SELECTED, {
          status: "warning",
          message: "No server selected",
        });
        return;
      }

      transitionState(STATES.CONNECTING, {
        status: "warning",
        message: "Connecting to server …",
      });
    }

    if (state === STATES.DISCONNECTED || state === STATES.ERROR) {
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
      if (selectedServer < knownServers.length) {
        reconnectTimeoutRef.current = setTimeout(() => {
          reconnectTimeoutRef.current = null;
          transitionState(STATES.RECONNECTING, {
            status: "warning",
            message: "Trying to reconnect …",
          });
        }, 1000);
      }
    }

    if (state === STATES.RECONNECTING) {
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
      reconnectTimeoutRef.current = setTimeout(() => {
        reconnectTimeoutRef.current = null;
        transitionState(STATES.SWITCHING_SERVER);
      }, 2000);
    }
  }, [knownServers.length, selectedServer, state, transitionState, url]);

  React.useEffect(() => {
    // The ref is ahead of the state if the server was switched in this very
    // render, in which case this attempt would be obsolete from the start.
    if (
      state !== STATES.CONNECTING ||
      stateRef.current !== STATES.CONNECTING
    ) {
      return;
    }

    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }

    let cancelled = false;

    connect(sortedUrls, authtoken)
      .then((wb) => {
        if (cancelled) {
          wb.close();
          return;
        }
        storeConnectedAddress(wb.serverAddress, server);
        transitionState(STATES.CONNECTED, {
          status: "ok",
          message: "Connected to server",
        });
        wb.onclose = () => {
          clearData();
          wbRef.current = null;
          setWb(null);
        };
        wbRef.current = wb;
        setWb(wb);
      })
      .catch((err) => {
        console.error(err);
        if (cancelled) {
          return;
        }
        transitionState(STATES.ERROR, {
          status: "error",
          message: "Could not connect",
        });
      });

    return () => {
      cancelled = true;
    };
  }, [authtoken, clearData, server, sortedUrls, state, transitionState]);

  const set = React.useCallback(
    (key, value) => {
      if (wb) {
        wb.set(key, value).catch((err) =>
          showSnackbar("error", `Could not set "${key}": ${errorMessage(err)}`),
        );
      }
    },
    [showSnackbar, wb],
  );

  const pget = React.useCallback(
    (pattern, callback) => {
      if (wb) {
        wb.pGet(pattern)
          .then(callback)
          .catch((err) =>
            showSnackbar(
              "error",
              `Could not get "${pattern}": ${errorMessage(err)}`,
            ),
          );
      }
    },
    [showSnackbar, wb],
  );

  const pdelete = React.useCallback(
    (requestPattern) => {
      if (wb) {
        wb.pDelete(requestPattern, true).catch((err) =>
          showSnackbar(
            "error",
            `Could not delete "${requestPattern}": ${errorMessage(err)}`,
          ),
        );
      }
    },
    [showSnackbar, wb],
  );

  const [editKey, setEditKey] = React.useState("");
  const [editValue, setEditValue] = React.useState("");
  const [json, setJson] = React.useState(false);

  const editContext = {
    setKey: setEditKey,
    setValue: setEditValue,
    key: editKey,
    value: editValue,
    json,
    setJson,
  };

  const [treeExpanded, setTreeExpanded] = React.useState(true);

  return (
    <Theme>
      <SettingsDrawer
        wbAddress={{ address: wb?.serverAddress, authtoken }}
        clientID={wb?.clientId()}
        showSnackbar={showSnackbar}
      >
        <Worterbuch wb={wb}>
          <Subscription subscribe={subscribe} unsubscribe={unsubscribe}>
            <EditContext.Provider value={editContext}>
              <Stack sx={{ width: "100vw", height: "100vh" }}>
                <Ornament />
                <Stack flexGrow={1} minHeight={0}>
                  <Locks />
                  <Stack flexGrow={1} overflow="auto">
                    <TopicTree data={data} pdelete={pdelete} />
                  </Stack>
                  <SetPanel set={set} />
                </Stack>
                <Ornament />
                <BottomPanel pget={pget} />
              </Stack>
              <Snackbar
                open={snackbarOpen}
                autoHideDuration={6000}
                onClose={handleSnackbarClose}
              >
                <Alert
                  onClose={handleSnackbarClose}
                  severity={snackbarSeverity}
                  variant="filled"
                  sx={{ width: "100%" }}
                >
                  {snackbarMessage}
                </Alert>
              </Snackbar>
            </EditContext.Provider>
          </Subscription>
        </Worterbuch>
      </SettingsDrawer>
    </Theme>
  );
}

function Ornament() {
  const theme = useTheme();
  return (
    <Box
      sx={{
        height: "0.1em",
        width: "100%",
        backgroundColor: theme.palette.primary.main,
      }}
    />
  );
}

function Locks() {
  return (
    <Accordion
      defaultExpanded={false}
      sx={{
        flexShrink: 0,
        backgroundColor: "transparent",
        backgroundImage: "none",
      }}
    >
      <AccordionSummary expandIcon={<ExpandMoreIcon />}>
        <Typography>Locks</Typography>
      </AccordionSummary>
      <AccordionDetails sx={{ paddingLeft: 1, paddingRight: 1 }}>
        <Stack
          overflow="auto"
          minHeight={0}
          maxHeight={"33vh"}
          paddingTop={"0.5em"}
        >
          <LockPanel />
        </Stack>
      </AccordionDetails>
    </Accordion>
  );
}

function mergeKeyValuePairs(kvps, data) {
  for (const { key, value } of kvps) {
    const segments = key.split("/");
    mergeIn(data, segments.shift(), segments, value);
  }
}

function removeKeyValuePairs(kvps, data) {
  for (const { key, value } of kvps) {
    const segments = key.split("/");
    remove(data, segments.shift(), segments, value);
  }
}

function mergeIn(data, headSegment, segmentsTail, value) {
  let child = data.get(headSegment);
  if (!child) {
    child = {};
    data.set(headSegment, child);
  }

  if (segmentsTail.length === 0) {
    child.value = value;
  } else {
    if (!child.children) {
      child.children = new SortedMap();
    }
    mergeIn(child.children, segmentsTail.shift(), segmentsTail, value);
  }
}

function remove(data, headSegment, segmentsTail) {
  let child = data.get(headSegment);
  if (!child) {
    return;
  }

  if (segmentsTail.length === 0) {
    child.value = undefined;
    if (!child.children?.size) {
      data.delete(headSegment);
    }
    return;
  } else {
    if (!child.children) {
      return;
    }
    remove(child.children, segmentsTail.shift(), segmentsTail);
    if (child.value === undefined && !child.children?.size) {
      data.delete(headSegment);
    }

    return;
  }
}
