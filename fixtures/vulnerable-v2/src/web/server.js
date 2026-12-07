const express = require("express");
const app = express();

app.get("/calc", (req, res) => {
  res.send(String(JSON.parse(req.query.value)));
});

module.exports = app;
