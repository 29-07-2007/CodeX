import type { ArchitectureComponent, ScannedFile } from "./types";

// Only infers a component when a concrete file or manifest entry supports it.
const SIGNALS: { layer: ArchitectureComponent["layer"]; label: string; test: (f: ScannedFile) => boolean }[] = [
  { layer: "Frontend", label: "React", test: (f) => /(^|\/)package\.json$/.test(f.path) && /"react"\s*:/.test(f.text) },
  { layer: "Frontend", label: "Next.js", test: (f) => /(^|\/)package\.json$/.test(f.path) && /"next"\s*:/.test(f.text) },
  { layer: "Frontend", label: "React components (JSX/TSX)", test: (f) => /\.(jsx|tsx)$/.test(f.path) },
  { layer: "API", label: "Express", test: (f) => /(^|\/)package\.json$/.test(f.path) && /"express"\s*:/.test(f.text) },
  { layer: "API", label: "Express routes", test: (f) => f.language === "JavaScript" && /\b(app|router)\.(get|post|put|delete|patch)\s*\(/.test(f.text) },
  { layer: "API", label: "Spring controllers", test: (f) => f.language === "Java" && /@(RestController|Controller|RequestMapping|GetMapping|PostMapping)\b/.test(f.text) },
  { layer: "API", label: "Java servlets", test: (f) => f.language === "Java" && /extends\s+HttpServlet|@WebServlet/.test(f.text) },
  { layer: "API", label: "Flask / FastAPI / Django", test: (f) => f.language === "Python" && /(from\s+flask\s+import|import\s+flask|from\s+fastapi|import\s+fastapi|from\s+django)/.test(f.text) },
  { layer: "Authentication", label: "JWT / token handling", test: (f) => f.language !== "Config" && /\b(jsonwebtoken|jwt\.(sign|verify|decode)|JwtParser|io\.jsonwebtoken|import\s+jwt)\b/.test(f.text) },
  { layer: "Authentication", label: "Spring Security", test: (f) => /spring-security|org\.springframework\.security/.test(f.text) },
  { layer: "Authentication", label: "Passport / Supabase Auth / NextAuth", test: (f) => /\b(passport|next-auth|supabase\.auth|@supabase\/ssr)\b/.test(f.text) },
  { layer: "Authentication", label: "Login handling code", test: (f) => f.language !== "Config" && f.language !== "SQL" && /\b(def\s+login|function\s+login|login\s*\(|authenticate\s*\()/i.test(f.text) },
  { layer: "Database", label: "JDBC", test: (f) => f.language === "Java" && /java\.sql\.|DriverManager\.getConnection|jdbc:/.test(f.text) },
  { layer: "Database", label: "SQL files", test: (f) => f.language === "SQL" },
  { layer: "Database", label: "Database client library", test: (f) => f.language !== "Config" && /\b(require\(['"](mysql2?|pg|mongoose|sequelize|sqlite3)['"]\)|from ['"](mysql2?|pg|mongoose|sequelize|prisma)['"]|import\s+(sqlite3|psycopg2|pymysql|sqlalchemy)|createClient\()/.test(f.text) },
  { layer: "Database", label: "Database library dependency", test: (f) => /(^|\/)(package\.json|requirements[\w-]*\.txt|pom\.xml)$/.test(f.path) && /(mysql|postgres|psycopg|sqlalchemy|mongoose|sequelize|mongodb|sqlite|hibernate|jdbc)/i.test(f.text) },
];

export function inferArchitecture(files: ScannedFile[]): ArchitectureComponent[] {
  const out: ArchitectureComponent[] = [];
  const seen = new Set<string>();
  for (const s of SIGNALS) {
    if (seen.has(s.label)) continue;
    const hit = files.find((f) => s.test(f));
    if (hit) {
      seen.add(s.label);
      out.push({ layer: s.layer, label: s.label, evidence: hit.path });
    }
  }
  return out;
}
