import * as fs from "fs";
import * as path from "path";

const DEFAULT_ROOT = path.join(
  process.env.HOME || "~",
  ".claude",
  "investigations"
);

export class ArtifactStore {
  private dir: string;

  constructor(repo: string, issueNumber: number, root?: string) {
    const repoName = repo.replace("/", "-");
    this.dir = path.join(root || DEFAULT_ROOT, repoName, `issue-${issueNumber}`);
    fs.mkdirSync(this.dir, { recursive: true });
  }

  get basePath(): string {
    return this.dir;
  }

  save(filename: string, content: string): string {
    const filePath = path.join(this.dir, filename);
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(filePath, content, "utf-8");
    return filePath;
  }

  read(filename: string): string | null {
    const filePath = path.join(this.dir, filename);
    if (!fs.existsSync(filePath)) return null;
    return fs.readFileSync(filePath, "utf-8");
  }

  exists(filename: string): boolean {
    return fs.existsSync(path.join(this.dir, filename));
  }

  saveSession(step: string, sessionId: string): void {
    const sessionsPath = path.join(this.dir, "sessions.json");
    let sessions: Record<string, string> = {};
    if (fs.existsSync(sessionsPath)) {
      sessions = JSON.parse(fs.readFileSync(sessionsPath, "utf-8"));
    }
    sessions[step] = sessionId;
    fs.writeFileSync(sessionsPath, JSON.stringify(sessions, null, 2), "utf-8");
  }

  getSession(step: string): string | null {
    const sessionsPath = path.join(this.dir, "sessions.json");
    if (!fs.existsSync(sessionsPath)) return null;
    const sessions = JSON.parse(fs.readFileSync(sessionsPath, "utf-8"));
    return sessions[step] || null;
  }
}
