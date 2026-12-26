import * as React from "react";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Typography,
} from "@mui/material";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { license, version } from "../../package.json";

export default function AboutDialog({ open, onClose }) {
  const [dependencies, setDependencies] = React.useState();
  const [failed, setFailed] = React.useState(false);

  // The license texts are only loaded when needed, since they are quite large.
  React.useEffect(() => {
    if (!open || dependencies) {
      return;
    }
    setFailed(false);
    import("virtual:dependency-licenses")
      .then((module) => setDependencies(module.default))
      .catch((err) => {
        console.error(err);
        setFailed(true);
      });
  }, [dependencies, open]);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth="md"
      aria-labelledby="about-title"
    >
      <DialogTitle id="about-title">About Wörterbuch Explorer</DialogTitle>
      <DialogContent dividers>
        <Typography>Version {version}</Typography>
        <Typography>License: {license}</Typography>
        <Typography variant="h6" component="h3" sx={{ mt: 2, mb: 1 }}>
          Dependencies{dependencies ? ` (${dependencies.length})` : null}
        </Typography>
        {dependencies ? (
          dependencies.map((dependency) => (
            <Dependency
              key={`${dependency.name}@${dependency.version}`}
              {...dependency}
            />
          ))
        ) : failed ? (
          <Alert severity="error">
            Could not load the license information. Reloading the page may help.
          </Alert>
        ) : (
          <CircularProgress aria-label="Loading license information" />
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}

function Dependency({ name, version, license, text }) {
  return (
    <Accordion disableGutters TransitionProps={{ unmountOnExit: true }}>
      <AccordionSummary expandIcon={<ExpandMoreIcon />}>
        <Typography sx={{ flexGrow: 1, overflowWrap: "anywhere" }}>
          {name} {version}
        </Typography>
        <Typography color="text.secondary" sx={{ mx: 1, flexShrink: 0 }}>
          {license}
        </Typography>
      </AccordionSummary>
      <AccordionDetails>
        <Typography
          variant="body2"
          sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
        >
          {text ?? "This package does not include a license text."}
        </Typography>
      </AccordionDetails>
    </Accordion>
  );
}
