import { createFileSchema } from "../File/file.dtos.js"
import { FileRepository } from "../File/file.repository.js"
import { GithubActions } from "../githubActions/github.actions.js"
import { Project } from "../Project/project.entity.js"
import { ProjectRepository } from "../Project/project.repository.js"
import { Branch } from "./branch.entity.js"
import { BranchRepository } from "./branch.repository.js"


export interface IBranchService {
    newBranch(projectId: string, userId: string, branch: string): Promise<{
        project: Project, branch: Branch, files: number, sucess: number
    }>
}

export class BranchService {
    constructor(
        private readonly projectRepo: ProjectRepository,
        private readonly branchRepo: BranchRepository,
        private readonly fileRepo: FileRepository,
        private readonly gitActions: GithubActions,
    ) { }

    async newBranch(projectId: string, userId: string, branch: string): Promise<{
        project: Project, branch: Branch, files: number, sucess: number
    }> {
        if (await this.branchRepo.getBranchByName(userId, branch)) throw new Error('Branch alredy exists');

        const project = await this.projectRepo.getProject(projectId, userId);
        if (!project) throw new Error('Project not found');

        const loadedRepo = await this.gitActions.loadRepo({
            owner: project.repoOwner,
            repo: project.name
        }, branch);

        const newBranch = await this.branchRepo.createBranch(branch, project.id)
        let successfullUpload = 0

        for (const f of loadedRepo) {
            const dto = createFileSchema.safeParse({
                language: f.language,
                path: f.path,
                fileName: f.path.split('/').pop(),
                code: f.code,
                sha: f.sha
            });
            if (!dto.success) continue;
            await this.fileRepo.createFile(dto.data, newBranch.id);
            successfullUpload++;
        }
        return { project: project, branch: newBranch, files: loadedRepo.length, sucess: successfullUpload };
    }
}