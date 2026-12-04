import { describe, it, expect } from 'vitest'
import { getOpenAPIDocument } from './openapi.js'
import {
  AI_GENERATED_NEWSLETTER_FIELDS,
  AI_GENERATED_PODCAST_DETAIL_FIELDS,
  AI_GENERATED_PODCAST_FIELDS,
  AI_GENERATED_STORY_DETAIL_FIELDS,
  AI_GENERATED_STORY_MARKER_FIELDS,
} from './aiProvenance.js'

describe('getOpenAPIDocument', () => {
  // Read loosely: the assertions walk nested schemas by name, which the OpenAPI types keep optional
  const doc: any = getOpenAPIDocument()
  const schemas = doc.components.schemas

  it('documents the partner API key as an optional bearer scheme', () => {
    expect(doc.components.securitySchemes.publicApiKey).toMatchObject({ type: 'http', scheme: 'bearer' })
    expect(doc.security).toEqual([{}, { publicApiKey: [] }])
    expect(doc.info.description).toContain('Authorization: Bearer')
  })

  it('documents the aiGenerated marker on every public story', () => {
    expect(schemas.PublicStory.required).toContain('aiGenerated')
    expect(schemas.PublicStory.properties.aiGenerated.$ref).toBe('#/components/schemas/AiGenerated')
  })

  it('lists exactly the registry fields as possible AI-generated field names', () => {
    expect(schemas.AiGenerated.properties.fields.items.enum).toEqual([...AI_GENERATED_STORY_MARKER_FIELDS])
  })

  it('labels every AI-generated field of the story schema, then describes it', () => {
    for (const field of AI_GENERATED_STORY_MARKER_FIELDS) {
      const description: string = schemas.PublicStory.properties[field].description
      expect(description.startsWith('AI-generated. '), field).toBe(true)
      expect(description.length, field).toBeGreaterThan('AI-generated. '.length)
    }
  })

  it('documents the ongoing story a story is part of, nullable, its AI title labeled', () => {
    expect(schemas.PublicStory.required).toContain('overview')
    expect(schemas.OverviewRef.properties.title.description.startsWith('AI-generated. ')).toBe(true)
    expect(schemas.OverviewRef.required).toEqual(['slug', 'title', 'stories', 'activity'])
    expect(schemas.OverviewRef.properties.stories.type).toBe('integer')
    // Its activity's turning points are marked by a model: labeled as the titles are
    const story = schemas.OverviewActivity.properties.stories.items
    expect(story.properties.turningPoint.description.startsWith('AI-generated. ')).toBe(true)
  })

  it("documents a researched story's extra sources, nullable and outside the AI marker", () => {
    expect(schemas.PublicStory.required).toContain('sources')
    expect(schemas.StorySources.required).toEqual(['count', 'outlets'])
    expect(AI_GENERATED_STORY_DETAIL_FIELDS).not.toContain('sources' as never)
  })

  it('serves the researched version and its flag on the single story only, labeled and listed in its marker', () => {
    const detail = schemas.PublicStoryDetail
    expect(doc.paths['/api/stories/{slug}'].get.responses['200'].content['application/json'].schema.$ref).toBe('#/components/schemas/PublicStoryDetail')
    expect(detail.required).toEqual(expect.arrayContaining(['research', 'researched', 'updates']))
    expect(detail.properties.researched.type).toBe('boolean')
    // The Updates a research pass records keep the earlier text readable: model-written, so labeled and listed
    expect(AI_GENERATED_STORY_DETAIL_FIELDS).toContain('updates')
    expect(detail.properties.updates.type).toBe('array')
    expect(detail.properties.aiGenerated.properties.fields.items.enum).toEqual([...AI_GENERATED_STORY_DETAIL_FIELDS])
    for (const field of AI_GENERATED_STORY_DETAIL_FIELDS) {
      expect(detail.properties[field].description.startsWith('AI-generated. '), field).toBe(true)
    }
    expect(schemas.PublicStory.properties.research).toBeUndefined()
    expect(schemas.PublicStory.properties.researched).toBeUndefined()
    expect(schemas.PublicStory.properties.updates).toBeUndefined()
  })

  it('labels every AI-generated field of a podcast episode and lists exactly those in its marker', () => {
    const episode = schemas.PodcastEpisode
    expect(episode.properties.aiGenerated.properties.fields.items.enum).toEqual([...AI_GENERATED_PODCAST_FIELDS])
    for (const field of AI_GENERATED_PODCAST_FIELDS) {
      expect(episode.properties[field].description.startsWith('AI-generated. '), field).toBe(true)
    }
    expect(doc.paths['/api/podcast'].get.responses['200']).toBeDefined()
  })

  it('labels the episode detail transcript as AI-generated and lists it in the detail marker', () => {
    const detail = schemas.PodcastEpisodeDetail
    expect(detail.properties.aiGenerated.properties.fields.items.enum).toEqual([...AI_GENERATED_PODCAST_DETAIL_FIELDS])
    for (const field of AI_GENERATED_PODCAST_DETAIL_FIELDS) {
      expect(detail.properties[field].description.startsWith('AI-generated. '), field).toBe(true)
    }
    expect(doc.paths['/api/podcast/episodes/{id}'].get.responses['404']).toBeDefined()
  })

  it('documents the incremental-sync filters on the story list, and minRelevance and mix on both feeds', () => {
    const names = (path: string) => doc.paths[path].get.parameters.map((p: any) => p.name)
    expect(names('/api/stories')).toEqual(expect.arrayContaining(['publishedSince', 'publishedBefore', 'minRelevance', 'page', 'search']))
    expect(names('/api/feed')).toEqual(['minRelevance', 'mix'])
    expect(names('/api/feed/{issueSlug}')).toEqual(expect.arrayContaining(['issueSlug', 'minRelevance', 'mix']))
    const minRelevance = doc.paths['/api/stories'].get.parameters.find((p: any) => p.name === 'minRelevance')
    expect(minRelevance.schema).toMatchObject({ minimum: 1, maximum: 10 })
    expect(minRelevance.description).toContain('relevance rating')
    expect(doc.paths['/api/stories'].get.responses['400']).toBeDefined()
  })

  it("labels the newsletter issue's AI fields and lists them in its marker", () => {
    const issue = schemas.NewsletterIssue
    expect(issue.properties.aiGenerated.properties.fields.items.enum).toEqual([...AI_GENERATED_NEWSLETTER_FIELDS])
    for (const field of AI_GENERATED_NEWSLETTER_FIELDS) {
      expect(issue.properties[field].description.startsWith('AI-generated. '), field).toBe(true)
    }
    expect(doc.paths['/api/newsletters'].get.responses['200']).toBeDefined()
    expect(doc.paths['/api/newsletters/{slug}'].get.responses['404']).toBeDefined()
  })

  it('asks republishers to label the AI text, in the API description', () => {
    expect(doc.info.description).toContain(
      'Story titles, labels, summaries, blurbs, and analyses are generated by AI and are not reviewed by an editor. ' +
        'If you republish them, label them as AI-generated.',
    )
  })
})
