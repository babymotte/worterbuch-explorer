import {
  Alert,
  Box,
  Button,
  IconButton,
  Snackbar,
  Stack,
  Tooltip,
} from "@mui/material";
import React from "react";
import AddIcon from "@mui/icons-material/Add";
import LinkIcon from "@mui/icons-material/Link";
import DeleteIcon from "@mui/icons-material/Delete";
import LockIcon from "@mui/icons-material/Lock";
import LockClockIcon from "@mui/icons-material/LockClock";
import LockOpenIcon from "@mui/icons-material/LockOpen";
import KeyEditor from "./KeyEditor";
import { useWb } from "./Worterbuch";
import useServerSubscriptions from "./serverSubscriptions";
import { useNavigate } from "react-router-dom";
import { useSubscription } from "./Subscription";

let nextId = 0;

function isActive(lock) {
  return lock.locking || lock.waiting || lock.locked;
}

export default function LockPanel() {
  const wb = useWb();
  const [locks, setLocks] = React.useState([]);
  const [lockError, setLockError] = React.useState(null);
  const closeLockError = React.useCallback((event, reason) => {
    if (reason === "clickaway") {
      return;
    }
    setLockError(null);
  }, []);

  // The server gives up all of a client's locks the moment its connection
  // drops, so a lost/replaced connection should immediately reset every row
  // that thought it was locking, waiting for, or holding a lock.
  React.useEffect(() => {
    setLocks((locks) =>
      locks.map((lock) =>
        isActive(lock)
          ? { ...lock, locking: false, waiting: false, locked: false }
          : lock,
      ),
    );
  }, [wb]);

  const addLock = React.useCallback(() => {
    setLocks((locks) => [
      ...locks,
      { id: nextId++, key: "", locking: false, waiting: false, locked: false },
    ]);
  }, []);

  const removeLock = React.useCallback(
    (id) => {
      const lock = locks.find((lock) => lock.id === id);
      // Locks belong to the client, not to a row, so releasing the key would
      // also take the lock away from any other row that is using it.
      const usedByOtherRow = locks.some(
        (other) => other.id !== id && other.key === lock.key && isActive(other),
      );
      if (wb && isActive(lock) && !usedByOtherRow) {
        wb.releaseLock(lock.key).catch((err) =>
          console.error("Error releasing lock:", err),
        );
      }
      setLocks((locks) => locks.filter((lock) => lock.id !== id));
    },
    [locks, wb],
  );

  const releaseLock = React.useCallback(
    (id) => {
      const { key } = locks.find((lock) => lock.id === id);
      if (wb) {
        wb.releaseLock(key).catch((err) =>
          console.error("Error releasing lock:", err),
        );
      }
      setLocks((locks) =>
        locks.map((lock) =>
          lock.key === key ? { ...lock, locked: false } : lock,
        ),
      );
    },
    [locks, wb],
  );

  const setLockKey = React.useCallback((id, key) => {
    setLocks((locks) =>
      locks.map((lock) => (lock.id === id ? { ...lock, key } : lock)),
    );
  }, []);

  // Called by worterbuch-js if the server reports that a lock we're holding
  // was lost, e.g. because its lease expired. Resets the row so it can be
  // locked again.
  const lockLost = React.useCallback((id, key) => {
    setLocks((locks) =>
      locks.map((lock) =>
        lock.id === id ? { ...lock, locked: false } : lock,
      ),
    );
    setLockError(`Lock on "${key}" was lost`);
  }, []);

  const lockNow = React.useCallback(
    (id, key) => {
      if (!wb || !key) {
        return;
      }
      setLocks((locks) =>
        locks.map((lock) =>
          lock.id === id ? { ...lock, locking: true } : lock,
        ),
      );
      wb.lock(key, () => lockLost(id, key))
        .then(() => {
          setLocks((locks) =>
            locks.map((lock) =>
              lock.id === id
                ? { ...lock, locking: false, locked: true }
                : lock,
            ),
          );
        })
        .catch((err) => {
          console.error("Error acquiring lock:", err);
          setLocks((locks) =>
            locks.map((lock) =>
              lock.id === id ? { ...lock, locking: false } : lock,
            ),
          );
          setLockError(`Could not acquire lock: ${err.message}`);
        });
    },
    [wb, lockLost],
  );

  const tryLock = React.useCallback(
    (id, key) => {
      if (!wb || !key) {
        return;
      }
      setLocks((locks) =>
        locks.map((lock) =>
          lock.id === id ? { ...lock, waiting: true } : lock,
        ),
      );
      wb.acquireLock(key, () => lockLost(id, key))
        .then(() => {
          setLocks((locks) =>
            locks.map((lock) =>
              lock.id === id ? { ...lock, waiting: false, locked: true } : lock,
            ),
          );
        })
        .catch((err) => {
          console.error("Error acquiring lock:", err);
          setLocks((locks) =>
            locks.map((lock) =>
              lock.id === id ? { ...lock, waiting: false } : lock,
            ),
          );
          setLockError(`Could not acquire lock: ${err.message}`);
        });
    },
    [wb, lockLost],
  );

  return (
    <Stack spacing={1}>
      {locks.map((lock) => (
        <LockRow
          key={lock.id}
          lockKey={lock.key}
          locking={lock.locking}
          waiting={lock.waiting}
          locked={lock.locked}
          setLockKey={(key) => setLockKey(lock.id, key)}
          lockNow={() => lockNow(lock.id, lock.key)}
          tryLock={() => tryLock(lock.id, lock.key)}
          releaseLock={() => releaseLock(lock.id)}
          remove={() => removeLock(lock.id)}
        />
      ))}
      <Stack direction="row" alignItems="center" spacing={2}>
        <AddLockButton onClick={addLock} />
        <Box sx={{ flexGrow: 1 }} />
        <SubscribeButton />
      </Stack>

      <Snackbar
        open={lockError != null}
        autoHideDuration={6000}
        onClose={closeLockError}
      >
        <Alert
          onClose={closeLockError}
          severity="error"
          variant="filled"
          sx={{ width: "100%" }}
        >
          {lockError}
        </Alert>
      </Snackbar>
    </Stack>
  );
}

function LockRow({
  lockKey,
  locking,
  waiting,
  locked,
  setLockKey,
  lockNow,
  tryLock,
  releaseLock,
  remove,
}) {
  const disabled = locking || waiting || locked;
  return (
    <Stack direction="row" alignItems="center" spacing={2}>
      <KeyEditor
        sx={{ flexGrow: 1 }}
        label="Key"
        keyStr={lockKey}
        onChange={setLockKey}
        onCommit={lockNow}
        disabled={disabled}
      />
      {!waiting && (
        <Button
          variant="contained"
          disabled={!lockKey || disabled}
          onClick={lockNow}
          startIcon={<LockIcon />}
        >
          {locked ? "Locked" : "Lock Now"}
        </Button>
      )}
      {!locked && (
        <Button
          variant="outlined"
          disabled={!lockKey || disabled}
          onClick={tryLock}
          startIcon={<LockClockIcon />}
        >
          {waiting ? "Waiting for Lock" : "Try Lock"}
        </Button>
      )}
      {locked && (
        <Button
          variant="outlined"
          onClick={releaseLock}
          startIcon={<LockOpenIcon />}
        >
          Release Lock
        </Button>
      )}
      <RemoveButton onClick={remove} />
    </Stack>
  );
}

function RemoveButton({ onClick, disabled }) {
  const [hovering, setHovering] = React.useState(false);
  return (
    <Tooltip
      title={disabled ? "Cannot remove while waiting for lock" : "Remove"}
      sx={{ opacity: hovering ? 1.0 : 0.2 }}
    >
      <Box component="span">
        <IconButton
          aria-label="Remove"
          onClick={onClick}
          disabled={disabled}
          size="small"
          onMouseEnter={() => setHovering(true)}
          onMouseLeave={() => setHovering(false)}
        >
          <DeleteIcon />
        </IconButton>
      </Box>
    </Tooltip>
  );
}

function AddLockButton({ onClick }) {
  const [hovering, setHovering] = React.useState(false);
  return (
    <Box sx={{ alignSelf: "flex-start" }}>
      <Tooltip title="Add lock" sx={{ opacity: hovering ? 1.0 : 0.2 }}>
        <IconButton
          size="small"
          onClick={onClick}
          onMouseEnter={() => setHovering(true)}
          onMouseLeave={() => setHovering(false)}
        >
          <AddIcon />
        </IconButton>
      </Tooltip>
    </Box>
  );
}

function SubscribeButton() {
  const [hovering, setHovering] = React.useState(false);
  const { setSubscription } = useServerSubscriptions();

  const { subscribe } = useSubscription();
  const navigate = useNavigate();

  const subscribeKey = React.useCallback(
    (key) => {
      const [sanitizedKey, urlSegment] = setSubscription(key);
      subscribe(sanitizedKey);
      const path = "/" + urlSegment;
      navigate(path);
    },
    [navigate, setSubscription, subscribe],
  );

  return (
    <Box sx={{ alignSelf: "flex-start" }}>
      <Tooltip title="View Locks" sx={{ opacity: hovering ? 1.0 : 0.2 }}>
        <IconButton
          size="small"
          onClick={() => subscribeKey("$SYS/locks/#")}
          onMouseEnter={() => setHovering(true)}
          onMouseLeave={() => setHovering(false)}
        >
          <LinkIcon />
        </IconButton>
      </Tooltip>
    </Box>
  );
}
