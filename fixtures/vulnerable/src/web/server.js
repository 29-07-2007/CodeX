// SYNTHETIC FIXTURE
const express = require("express");
const app = express();

app.get("/calc", (req, res) => {
  const result = eval(req.query.expr);
  res.send(String(result));
});

app.get("/user", (req, res) => {
  const sql = `SELECT * FROM users WHERE id = ${req.query.id}`;
  res.send(sql);
});

module.exports = app;
