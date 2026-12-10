
import { getEncoding } from "js-tiktoken";

export class Tokenizer {
    constructor(
        private readonly enc = getEncoding("o200k_base")
    ){}

    tokenize(text: string): {tokens: number[], tokensLength: number} {
        const tokenized = this.enc.encode(text);
        return {
            tokens: tokenized,
            tokensLength: tokenized.length
        }
    }

    private countTokens(text: string): number {
        return this.enc.encode(text).length
    }

    estimatePromptTokens(message: {role: string, content: string}[]): number {
        return message.reduce((acc, m) => acc + this.countTokens(m.content) + 4, 0) + 3;
    }

}