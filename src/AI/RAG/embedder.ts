import { type FeatureExtractionPipeline, pipeline } from '@huggingface/transformers'

export class Embedder {

    private extractor: Promise<FeatureExtractionPipeline> | null = null;

    constructor(public readonly model: string){}

    async embed(text: string): Promise<number[]> {
        this.extractor ??= pipeline('feature-extraction', this.model) as Promise<FeatureExtractionPipeline>;
        const output = await (await this.extractor)(text, {pooling: 'mean', normalize: true});
        return Array.from(output.data as Float16Array);
    }
}