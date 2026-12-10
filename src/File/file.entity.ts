

export interface IFile {
    id?: string | null
    language: string
    path: string
    fileName: string
    code: string
    sha: string
    createdAt?: Date | null
    updatedAt?: Date | null
    branchId?: string | null
}

export class File {
    id?: string | null
    language!: string
    path!: string
    fileName!: string
    code!: string
    sha!: string
    createdAt?: Date | null
    updatedAt?: Date | null
    branchId?: string | null

    constructor(props: IFile){
        Object.assign(this, props)
    }
}