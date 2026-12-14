import { AppError } from "../../AppError.js";

export interface IChunk {
    index: number
    text: string
    start: number
    end: number
}

export class Chuncks {

    private readonly CODE_SEPARATORS: RegExp[] = [
        /\n(?=(export\s+)?(async\s+)?(function|class|interface|type|enum|const|let)\s)/g, // antes de una declaración top-level
        /\n}\n/g,      // cierre de bloque en columna 0 (fin de función/clase)
        /\n\s*\n/g,    // línea en blanco
        /;\n|}\n/g,    // fin de sentencia o de bloque interno
        /\n/g,         // cualquier fin de línea (último recurso)
    ];

    private findCodeCut(window: string, minCut: number): number {
        for (const sep of this.CODE_SEPARATORS) {
            let last = -1;
            for (const m of window.matchAll(sep)) {
                const pos = m.index! + m[0].length;
                if (pos > minCut) last = pos;
            }
            if (last !== -1) return last;
        }
        return -1;
    }

    chunkText(text: string, maxChars: number, overlap: number): IChunk[] {

        if (overlap >= maxChars) throw new AppError(500, 'Overlap must be less than maxChars');

        let chunks: IChunk[] = [];
        let start = 0;

        while (start < text.length) {
            let end = Math.min(start + maxChars, text.length);
            if (end < text.length) {
                const window = text.slice(start, end);
                const cut = this.findCodeCut(window, maxChars * 0.3);
                if (cut !== -1) end = start + cut;
            }
            const chunckText = text.slice(start, end).trim();
            if (chunckText) chunks.push({ index: chunks.length, text: chunckText, start, end })

            if (end >= text.length) break;
            start = Math.max(end - overlap, start + 1);
        }

        return chunks;
    }
}