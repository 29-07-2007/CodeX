import type { Language, Level, Rule, RuleMatch, ScannedFile } from "@/lib/scanner/types";
import { shannonEntropy } from "@/lib/scanner/redact";

const CODE: Language[] = ["Java", "Python", "JavaScript", "TypeScript"];

const isComment = (l: string) => /^\s*(\/\/|#|\*|\/\*|<!--)/.test(l);

function eachLine(file: ScannedFile, fn: (line: string, n: number, lines: string[]) => RuleMatch | RuleMatch[] | null, skipComments = true): RuleMatch[] {
  const out: RuleMatch[] = [];
  const lines = file.text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.length > 2000) continue; // minified / generated
    if (skipComments && isComment(l)) continue;
    const r = fn(l, i + 1, lines);
    if (r) Array.isArray(r) ? out.push(...r) : out.push(r);
  }
  return out;
}

// ---------------------------------------------------------------- 1. Secrets
const PLACEHOLDER =
  /^(?:your[_-]|<|\$\{|%\(|\{\{|xxx|\*{3,}|changeme|change_me|example|placeholder|todo|dummy|test|sample|password$|secret$|token$|null$|none$|undefined$|process\.env|os\.environ|\[redacted\])/i;
const SECRET_ASSIGN =
  /\b([\w-]*(?:api[_-]?key|apikey|secret|token|passw(?:or)?d|pwd|access[_-]?key|private[_-]?key|client[_-]?secret)[\w-]*)\s*["']?\s*[:=]\s*(["'`])([^"'`\n]{6,})\2/i;
const PROVIDER: { re: RegExp; name: string }[] = [
  { re: /AKIA[0-9A-Z]{16}/, name: "AWS access key ID" },
  { re: /\bsk_live_[A-Za-z0-9]{8,}/, name: "Stripe live key" },
  { re: /\bgh[pousr]_[A-Za-z0-9]{30,}/, name: "GitHub token" },
  { re: /\bxox[abprs]-[A-Za-z0-9-]{10,}/, name: "Slack token" },
  { re: /AIza[0-9A-Za-z_-]{35}/, name: "Google API key" },
  { re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/, name: "Private key block" },
];

const secretsRule: Rule = {
  id: "SEC-001",
  category: "Hardcoded Secrets",
  title: "Possible hardcoded secret",
  severity: "HIGH",
  languages: "*",
  description: "A secret-like value (key, token or password) appears to be written directly in source or configuration.",
  why: "Anyone who can read the repository or the shipped code may be able to use the credential. Secrets committed to version control are hard to fully revoke from history.",
  recommendation:
    "Move the value to an environment variable or a secret manager, rotate the credential if it was real, and review who had access to this file.",
  before: 'const API_KEY = "sk_live_abc123...";',
  after: "const API_KEY = process.env.API_KEY; // set outside source control",
  check(file) {
    return eachLine(
      file,
      (line, n) => {
        for (const p of PROVIDER) {
          if (p.re.test(line)) {
            return { line: n, confidence: "HIGH", matched: line, note: `Matches the format of a ${p.name}.` };
          }
        }
        const m = SECRET_ASSIGN.exec(line);
        if (!m) return null;
        const value = m[3];
        if (PLACEHOLDER.test(value.trim())) return null;
        if (/\s/.test(value) && value.length > 40) return null; // prose
        if (/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) return null;
        const name = m[1].toLowerCase();
        const h = shannonEntropy(value);
        let confidence: Level = "LOW";
        if (h >= 3.5 && value.length >= 16) confidence = "HIGH";
        else if (h >= 3 || /key|token|secret/.test(name)) confidence = "MEDIUM";
        const severity: Level = confidence === "LOW" ? "MEDIUM" : "HIGH";
        return { line: n, confidence, severity, matched: line, note: "Secret-like variable assigned a literal value." };
      },
      false,
    );
  },
};

// ------------------------------------------------------------------ 2. SQLi
const SQL_KW = /\b(select\s.+\sfrom|insert\s+into|update\s+\w+\s+set|delete\s+from)\b/i;
const USER_INPUT =
  /(getParameter|getHeader|getQueryString|req\.(?:body|query|params)|request\.(?:args|form|GET|POST|json|values)|request\.getParameter|params\[|input\(|@RequestParam|@PathVariable)/;

const sqliRule: Rule = {
  id: "SQL-001",
  category: "SQL Injection Indicators",
  title: "Potential SQL injection pattern",
  severity: "HIGH",
  languages: CODE,
  description: "A SQL statement appears to be built by concatenating or interpolating values into the query text.",
  why: "If the combined value is controlled by a user, it may be able to change the meaning of the query. This is a pattern indicator, not a confirmed exploit.",
  recommendation: "Review how this query is built. Use parameterized / prepared statements so values are passed separately from the SQL text.",
  before: 'String q = "SELECT * FROM users WHERE name = \'" + name + "\'";\nstmt.executeQuery(q);',
  after: 'PreparedStatement ps = conn.prepareStatement("SELECT * FROM users WHERE name = ?");\nps.setString(1, name);\nps.executeQuery();',
  check(file) {
    const isPy = file.language === "Python";
    const isJs = file.language === "JavaScript" || file.language === "TypeScript";
    return eachLine(file, (line, n, lines) => {
      if (!SQL_KW.test(line)) return null;
      let built = false;
      if (/["'`]\s*\+\s*[A-Za-z_(]/.test(line) || /[A-Za-z_)\]]\s*\+\s*["'`]/.test(line)) built = true; // concat
      if (isJs && /`[^`]*\$\{[^}]+\}[^`]*`/.test(line)) built = true; // template literal
      if (isPy && (/\bf["'][^"']*\{[^}]+\}/.test(line) || /["']\s*%\s*[\w(]/.test(line) || /\.format\(/.test(line))) built = true;
      if (file.language === "Java" && /String\.format\(/.test(line)) built = true;
      if (!built) return null;
      const ctx = lines.slice(Math.max(0, n - 6), n).join("\n");
      const tainted = USER_INPUT.test(ctx);
      return {
        line: n,
        confidence: tainted ? "HIGH" : "MEDIUM",
        matched: line,
        note: tainted
          ? "Query text is combined with a value that appears to come from request input nearby."
          : "Query text is combined with a variable; its origin was not determined.",
      };
    });
  },
};

// ---------------------------------------------------------------- 3. Danger
interface Danger { re: RegExp; langs: Language[]; label: string; confidence: Level; severity: Level; hint: string }
const DANGERS: Danger[] = [
  { re: /(^|[^.\w])eval\s*\(/, langs: ["JavaScript", "TypeScript", "Python"], label: "eval()", confidence: "HIGH", severity: "HIGH", hint: "Evaluates a string as code." },
  { re: /\bnew\s+Function\s*\(/, langs: ["JavaScript", "TypeScript"], label: "new Function()", confidence: "HIGH", severity: "HIGH", hint: "Builds executable code from a string." },
  { re: /\bchild_process\b.*\.(exec|execSync)\s*\(|(^|[^.\w])execSync?\s*\(/, langs: ["JavaScript", "TypeScript"], label: "child_process.exec", confidence: "MEDIUM", severity: "HIGH", hint: "Runs a shell command from a string." },
  { re: /\bdangerouslySetInnerHTML\b|\.innerHTML\s*=/, langs: ["JavaScript", "TypeScript"], label: "Raw HTML injection", confidence: "MEDIUM", severity: "MEDIUM", hint: "Writes unescaped HTML into the page." },
  { re: /\bos\.system\s*\(|\bos\.popen\s*\(/, langs: ["Python"], label: "os.system", confidence: "MEDIUM", severity: "HIGH", hint: "Runs a shell command from a string." },
  { re: /subprocess\.\w+\(.*shell\s*=\s*True/, langs: ["Python"], label: "subprocess with shell=True", confidence: "MEDIUM", severity: "HIGH", hint: "Runs through a shell, which interprets metacharacters." },
  { re: /(^|[^.\w])exec\s*\(/, langs: ["Python"], label: "exec()", confidence: "HIGH", severity: "HIGH", hint: "Executes a string as code." },
  { re: /\bpickle\.loads?\s*\(|\bmarshal\.loads?\s*\(/, langs: ["Python"], label: "pickle deserialization", confidence: "MEDIUM", severity: "HIGH", hint: "Deserializing untrusted data can run code." },
  { re: /\byaml\.load\s*\((?![^)]*Safe)/, langs: ["Python"], label: "yaml.load without SafeLoader", confidence: "MEDIUM", severity: "MEDIUM", hint: "Unsafe YAML loading may construct arbitrary objects." },
  { re: /Runtime\.getRuntime\(\)\.exec\s*\(|new\s+ProcessBuilder\s*\(/, langs: ["Java"], label: "Runtime.exec / ProcessBuilder", confidence: "MEDIUM", severity: "HIGH", hint: "Starts an operating-system process." },
  { re: /new\s+ObjectInputStream\s*\(/, langs: ["Java"], label: "Java native deserialization", confidence: "MEDIUM", severity: "HIGH", hint: "Deserializing untrusted data can be dangerous." },
  { re: /ScriptEngine.*\.eval\s*\(/, langs: ["Java"], label: "ScriptEngine.eval", confidence: "MEDIUM", severity: "HIGH", hint: "Evaluates script text at runtime." },
];

const dangerRule: Rule = {
  id: "DNG-001",
  category: "Dangerous Function Usage",
  title: "Potentially unsafe function usage",
  severity: "HIGH",
  languages: CODE,
  description: "A function that executes or evaluates dynamic content was found. It was NOT executed by this tool.",
  why: "Such functions become risky when their input can be influenced by a user or external system.",
  recommendation: "Check where the argument comes from. Prefer safe APIs (argument arrays instead of shell strings, JSON parsing instead of eval, safe loaders).",
  before: "eval(userExpression);",
  after: "const value = JSON.parse(userText); // data only, no code execution",
  check(file) {
    return eachLine(file, (line, n) => {
      const out: RuleMatch[] = [];
      for (const d of DANGERS) {
        if (!d.langs.includes(file.language) || !d.re.test(line)) continue;
        const constantArg = /\w\s*\(\s*(["'])[^"']*\1\s*\)\s*;?\s*$/.test(line); // whole call is f("literal")
        const dynamic = !constantArg && /[+`$]|%s|\bf["']|\w\s*\)\s*;?$/.test(line);
        out.push({
          line: n,
          confidence: dynamic ? d.confidence : "LOW",
          severity: d.severity,
          matched: line,
          note: `${d.label}: ${d.hint}${dynamic ? "" : " The argument looks constant, so this may be benign."}`,
        });
        break;
      }
      return out;
    });
  },
};

// ---------------------------------------------------------------- 4. Exposure
const LOG_CALL = /\b(console\.(log|info|debug|warn|error)|System\.out\.print(ln)?|System\.err\.print(ln)?|logger\.\w+|log\.(info|debug|warn|error)|logging\.\w+|print)\s*\(/;
const SENSITIVE_WORD = /\b(passw(or)?d|passwd|pwd|token|secret|authorization|bearer|api[_-]?key|ssn|credit[_-]?card|card[_-]?number|cvv)\b/i;

const exposureRule: Rule = {
  id: "EXP-001",
  category: "Sensitive Information Exposure",
  title: "Sensitive value may be logged or printed",
  severity: "MEDIUM",
  languages: CODE,
  description: "A logging or output statement references a sensitive-sounding value (password, token, authorization, card or personal data).",
  why: "Logs are often stored, shipped to third parties and read by many people. Sensitive values written there can leak.",
  recommendation: "Remove the sensitive value from the log message, or log only a non-sensitive identifier. Never log full credentials or tokens.",
  before: 'logger.info("login for " + user + " password=" + password);',
  after: 'logger.info("login attempt for user id " + user.getId());',
  check(file) {
    return eachLine(file, (line, n) => {
      if (!LOG_CALL.test(line) || !SENSITIVE_WORD.test(line)) return null;
      const afterCall = line.slice(line.search(LOG_CALL));
      const inLiteralOnly = !/[+,]\s*[\w.()]*(passw|token|secret|auth|key|ssn|card|cvv)/i.test(afterCall) && !/\$\{[^}]*(passw|token|secret|auth|key)/i.test(afterCall) && !/\{[^}]*(passw|token|secret|auth|key)[^}]*\}/i.test(afterCall) && !/%s/.test(afterCall);
      return {
        line: n,
        confidence: inLiteralOnly ? "LOW" : "MEDIUM",
        matched: line,
        note: inLiteralOnly
          ? "The sensitive word may appear only inside a message string, not as a logged value."
          : "A variable with a sensitive-sounding name appears to be written to logs/output.",
      };
    });
  },
};

// ---------------------------------------------------------------- 5. Auth
interface AuthPat { re: RegExp; langs: Language[] | "*"; title: string; confidence: Level; severity: Level; note: string }
const AUTH_PATTERNS: AuthPat[] = [
  { re: /MessageDigest\.getInstance\(\s*["'](MD5|SHA-?1)["']|hashlib\.(md5|sha1)\s*\(|createHash\(\s*["'](md5|sha1)["']\)|\b(md5|sha1)\s*\(\s*\$?\w*pass/i, langs: CODE, title: "Weak hash algorithm (MD5/SHA-1)", confidence: "MEDIUM", severity: "MEDIUM", note: "MD5/SHA-1 are fast, broken hashes. If used for passwords this is an insecure pattern; if used for checksums it may be fine." },
  { re: /passw(or)?d\w*\s*(\.equals\(|==+|!=+)\s*["'][^"']+["']|["'][^"']+["']\s*(\.equals\(|==+)\s*\w*passw/i, langs: CODE, title: "Password compared with a literal", confidence: "HIGH", severity: "HIGH", note: "A password is compared directly to a fixed string, which suggests a built-in credential." },
  { re: /(alg|algorithm)s?["']?\s*[:=]\s*\[?\s*["']none["']/i, langs: CODE, title: "JWT 'none' algorithm accepted", confidence: "HIGH", severity: "HIGH", note: "Accepting the 'none' algorithm disables signature verification." },
  { re: /verify_signature["']?\s*[:=]\s*False|jwt\.decode\([^)]*verify\s*=\s*False/, langs: ["Python"], title: "JWT signature verification disabled", confidence: "HIGH", severity: "HIGH", note: "Tokens are decoded without checking the signature." },
  { re: /\.equals\(\s*password\s*\)|password\s*\.equals\(\s*\w+\.getPassword\(\)\s*\)/, langs: ["Java"], title: "Plain-text password comparison", confidence: "LOW", severity: "MEDIUM", note: "Passwords appear to be compared in plain text rather than via a salted hash." },
  { re: /\bpassword\s*==\s*\w+\.password\b|\.password\s*===?\s*(req|request|body|password)\b/, langs: ["JavaScript", "TypeScript", "Python"], title: "Plain-text password comparison", confidence: "LOW", severity: "MEDIUM", note: "Passwords appear to be compared in plain text rather than via a salted hash." },
];

const authRule: Rule = {
  id: "AUTH-001",
  category: "Authentication Weakness",
  title: "Authentication weakness indicator",
  severity: "MEDIUM",
  languages: CODE,
  description: "A selected insecure authentication pattern was found.",
  why: "Weak password handling or token verification can let attackers bypass or brute-force authentication.",
  recommendation: "Use a slow salted password hash (bcrypt, scrypt, Argon2), verify token signatures with a fixed algorithm, and avoid built-in credentials.",
  before: 'MessageDigest.getInstance("MD5").digest(password.getBytes());',
  after: "// Use a password hashing library, e.g. BCrypt.hashpw(password, BCrypt.gensalt())",
  check(file) {
    return eachLine(file, (line, n) => {
      for (const p of AUTH_PATTERNS) {
        if (p.langs !== "*" && !p.langs.includes(file.language)) continue;
        if (p.re.test(line)) return { line: n, confidence: p.confidence, severity: p.severity, matched: line, note: `${p.title}. ${p.note}` };
      }
      return null;
    });
  },
};

// ---------------------------------------------------------------- 6. Config
interface CfgPat { re: RegExp; langs: Language[]; title: string; confidence: Level; severity: Level; note: string }
const ALL_TEXT: Language[] = [...CODE, "Config"];
const CFG_PATTERNS: CfgPat[] = [
  { re: /\bapp\.run\([^)]*debug\s*=\s*True|^\s*DEBUG\s*=\s*True\b/, langs: ["Python"], title: "Debug mode enabled", confidence: "HIGH", severity: "MEDIUM", note: "Debug mode can expose stack traces or an interactive console." },
  { re: /\bverify\s*=\s*False\b/, langs: ["Python"], title: "TLS certificate verification disabled", confidence: "HIGH", severity: "HIGH", note: "HTTPS certificates are not validated." },
  { re: /rejectUnauthorized\s*:\s*false|NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*["']?0/, langs: ALL_TEXT, title: "TLS certificate verification disabled", confidence: "HIGH", severity: "HIGH", note: "HTTPS certificates are not validated." },
  { re: /origin\s*:\s*["']\*["']|Access-Control-Allow-Origin["']?\s*[:,]\s*["']\*["']|allowedOrigins?\s*\(\s*["']\*["']\s*\)|CORS_ORIGIN_ALLOW_ALL\s*=\s*True/, langs: ALL_TEXT, title: "CORS allows any origin", confidence: "MEDIUM", severity: "MEDIUM", note: "Any website may be allowed to call this API from a browser." },
  { re: /csrf\(\)\.disable\(\)|csrf\.disable\(|\.csrf\(\s*(?:csrf\s*->\s*csrf\.)?disable/, langs: ["Java"], title: "CSRF protection disabled", confidence: "MEDIUM", severity: "MEDIUM", note: "CSRF protection is switched off; may be fine for stateless token APIs." },
  { re: /management\.endpoints\.web\.exposure\.include\s*[=:]\s*\*/, langs: ["Config"], title: "All actuator endpoints exposed", confidence: "HIGH", severity: "MEDIUM", note: "Management endpoints may reveal internal information." },
  { re: /server\.ssl\.enabled\s*[=:]\s*false|useSSL\s*=\s*false/i, langs: ["Config", "Java"], title: "TLS disabled in configuration", confidence: "HIGH", severity: "MEDIUM", note: "Transport encryption is turned off." },
  { re: /^\s*(debug|DEBUG)\s*[:=]\s*(true|True|1)\s*$/, langs: ["Config"], title: "Debug flag enabled in configuration", confidence: "MEDIUM", severity: "LOW", note: "Debug settings should normally be off in production." },
  { re: /\bhttp:\/\/(?!localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|schemas\.|www\.w3\.org|maven\.apache\.org|xmlns)[\w.-]+\.[a-z]{2,}/i, langs: ["Config"], title: "Non-encrypted (http://) endpoint in configuration", confidence: "LOW", severity: "LOW", note: "Traffic to this endpoint may be unencrypted." },
  { re: /\bsetAllowedOrigins?\(.*"\*"|@CrossOrigin\s*\(\s*origins\s*=\s*"\*"|@CrossOrigin\s*$/, langs: ["Java"], title: "CORS allows any origin", confidence: "MEDIUM", severity: "MEDIUM", note: "Any website may be allowed to call this API from a browser." },
];

const configRule: Rule = {
  id: "CFG-001",
  category: "Insecure Configuration",
  title: "Security-sensitive configuration",
  severity: "MEDIUM",
  languages: ALL_TEXT,
  description: "A configuration or code setting that weakens security was found.",
  why: "Settings such as debug mode, disabled certificate checks or open CORS can widen the attack surface if they reach production.",
  recommendation: "Confirm the setting is limited to local development, otherwise switch to the secure default.",
  before: "requests.get(url, verify=False)",
  after: "requests.get(url)  # verify=True is the default",
  check(file) {
    return eachLine(file, (line, n) => {
      for (const p of CFG_PATTERNS) {
        if (!p.langs.includes(file.language)) continue;
        if (p.re.test(line)) return { line: n, confidence: p.confidence, severity: p.severity, matched: line, note: `${p.title}. ${p.note}` };
      }
      return null;
    });
  },
};

// ---------------------------------------------------------------- 7. Dependencies
const depRule: Rule = {
  id: "DEP-001",
  category: "Dependency Review",
  title: "Dependency requires review",
  severity: "LOW",
  languages: "*",
  fileFilter: (p) => /(^|\/)(package\.json|requirements[\w-]*\.txt|pom\.xml)$/i.test(p),
  description: "A dependency is declared without a fixed version (wildcard, 'latest', range, snapshot or remote URL). No vulnerability database is integrated, so no dependency is claimed to be vulnerable.",
  why: "Unpinned dependencies can change silently between installs, and their security status cannot be reviewed reproducibly.",
  recommendation: "Pin dependencies to specific versions, use a lockfile, and check them with a vulnerability database or your package manager's audit command.",
  before: '"left-pad": "*"',
  after: '"left-pad": "1.3.0"',
  check(file) {
    const out: RuleMatch[] = [];
    const lines = file.text.split(/\r?\n/);
    const name = file.name.toLowerCase();
    if (name === "package.json") {
      let inDeps = false;
      lines.forEach((l, i) => {
        if (/"(dependencies|devDependencies|peerDependencies|optionalDependencies)"\s*:\s*\{/.test(l)) inDeps = true;
        else if (inDeps && /^\s*\}/.test(l)) inDeps = false;
        else if (inDeps) {
          const m = /"([^"]+)"\s*:\s*"([^"]*)"/.exec(l);
          if (m && (/^(\*|latest|x|)$/i.test(m[2]) || /^(git|http|https|github):|\/\//i.test(m[2]) || />=|\|\|/.test(m[2])))
            out.push({ line: i + 1, confidence: "MEDIUM", matched: l, note: `"${m[1]}" is declared as "${m[2] || "(empty)"}", which is not a fixed version.` });
        }
      });
    } else if (name.endsWith(".txt")) {
      lines.forEach((l, i) => {
        const t = l.trim();
        if (!t || t.startsWith("#") || t.startsWith("-")) return;
        if (!/==/.test(t)) out.push({ line: i + 1, confidence: "MEDIUM", matched: l, note: `"${t}" is not pinned with ==.` });
      });
    } else if (name === "pom.xml") {
      lines.forEach((l, i) => {
        const m = /<version>\s*([^<]+)\s*<\/version>/.exec(l);
        if (m && (/SNAPSHOT|LATEST|RELEASE|[\[\(],/.test(m[1]))) out.push({ line: i + 1, confidence: "MEDIUM", matched: l, note: `Version "${m[1]}" is a snapshot, range or floating version.` });
      });
    }
    return out;
  },
};

export const RULES: Rule[] = [secretsRule, sqliRule, dangerRule, exposureRule, authRule, configRule, depRule];

export function rulesFor(file: ScannedFile): Rule[] {
  return RULES.filter((r) => {
    if (r.fileFilter) return r.fileFilter(file.path);
    return r.languages === "*" ? true : r.languages.includes(file.language);
  });
}
