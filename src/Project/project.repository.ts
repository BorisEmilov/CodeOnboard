
import { createProjectDto } from "./project.dto.js";
import { Project } from "./project.entity.js";
import { PrismaService } from "../PrismaService.js";
import { AppError } from "../AppError.js";
import { Prisma } from "@prisma/client";


export interface IProjectRepository {
    createProject(dto: createProjectDto, userId: string): Promise<Project>;
    getProject(userId: string, projectId: string): Promise<Project>;
    getProjectsByName(userId: string, projectName: string): Promise<Project[]>;
    getProjectByRepo(userId: string, owner: string, name: string): Promise<Project | null>;
    getAllOwnerProjects(userId: string, owner: string): Promise<Project[]>;
    getAllUserProjects(userId: string): Promise<Project[]>;
    deleteProject(projectId: string, userId: string): Promise<string[]>;
}

export class ProjectRepository implements IProjectRepository {
    constructor(
        private readonly db: PrismaService
    ) { }

    async createProject(dto: createProjectDto, userId: string): Promise<Project> {
        try {
            const proj = await this.db.project.create({ data: { ...dto, userId } });
            return new Project(proj);
        } catch (e) {
            if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
                throw new AppError(409, 'Project already exists');
            }
            throw new AppError(500, 'Error creating project');
        }
    }

    async getProject(userId: string, projectId: string): Promise<Project> {
        const result = await this.db.project.findFirst({
            where: {id: projectId, userId}
        });
        if(!result) throw new AppError(404, 'Project not found');
        return new Project(result)
    }

    // Puede haber varios: mismo nombre de repo con distinto owner (forks)
    async getProjectsByName(userId: string, projectName: string): Promise<Project[]> {
        const result = await this.db.project.findMany({
            where: { userId, name: { equals: projectName, mode: 'insensitive' } },
            orderBy: { repoOwner: 'asc' }
        });
        return result.map(r => new Project(r));
    }

    // owner + nombre identifican el repo en GitHub (sin distinguir mayúsculas, como GitHub)
    async getProjectByRepo(userId: string, owner: string, name: string): Promise<Project | null> {
        const result = await this.db.project.findFirst({
            where: {
                userId,
                repoOwner: { equals: owner, mode: 'insensitive' },
                name: { equals: name, mode: 'insensitive' },
            }
        });
        if(!result) return null;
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

    // Devuelve los ids de los archivos borrados en cascada (para limpiar sus vectores en Supabase)
    async deleteProject(projectId: string, userId: string): Promise<string[]>{
        const project = await this.db.project.findFirst({where: {id: projectId}});
        if(!project) throw new AppError(404, 'Project not found');
        if(project.userId !== userId) throw new AppError(403, 'Forbidden');

        const [files] = await this.db.$transaction([
            this.db.file.findMany({ where: { branch: { projectId: project.id } }, select: { id: true } }),
            this.db.project.delete({ where: { id: project.id } }),
        ]);
        return files.map(f => f.id);
    }
}