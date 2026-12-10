
import { createProjectDto } from "./project.dtos.js";
import { Project } from "./project.entity.js";
import { PrismaService } from "../PrismaService.js";


export interface IProjectRepository {
    createProject(dto: createProjectDto, userId: string): Promise<Project>;
    getProject(userId: string, projectId: string): Promise<Project>;
    getProjectByName(userId: string, projectName: string): Promise<Project>;
    getAllOwnerProjects(userId: string, owner: string): Promise<Project[]>;
    getAllUserProjects(userId: string): Promise<Project[]>;
}

export class ProjectRepository implements IProjectRepository {
    constructor(
        private readonly db: PrismaService
    ) { }

    async createProject(dto: createProjectDto, userId: string): Promise<Project> {
        const proj = await this.db.project.create({ data: { ...dto, userId } });
        if (!proj) throw new Error();
        return new Project(proj);
    }

    async getProject(userId: string, projectId: string): Promise<Project> {
        const result = await this.db.project.findFirst({
            where: {id: projectId, userId}
        });
        if(!result) throw new Error('Project not found');
        return new Project(result)
    }

    async getProjectByName(userId: string, projectName: string): Promise<Project> {
        const result = await this.db.project.findFirst({
            where: {name: projectName, userId}
        });
        if(!result) throw new Error('Project not found');
        return new Project(result);
    }

    async getAllOwnerProjects(userId: string, owner: string): Promise<Project[]> {
        const result = await this.db.project.findMany({
            where: {repoOwner: owner, userId}
        });
        if(!result || result.length === 0) return [];
        return result.map(r => new Project(r));
    }

    async getAllUserProjects(userId: string): Promise<Project[]> {
        const result = await this.db.project.findMany({
            where: {userId}
        });
        if(!result || result.length === 0) return [];
        return result.map(r => new Project(r));
    }
}