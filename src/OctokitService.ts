import "dotenv/config";
import { Octokit } from "octokit";

export class OctokitService extends Octokit {
  constructor(token: string | undefined = process.env.GITHUB_TOKEN) {
    super({ auth: token });
  }
}
