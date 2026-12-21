import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPedroSearchUrl,
  buildPubMedQuery,
  buildSafePdfFileName,
  dedupeScientificArticles,
  parsePubMedXmlArticles,
  reconstructOpenAlexAbstract,
  type ScientificArticle,
} from './scientificSearch';

test('buildPubMedQuery appends Cochrane Database Syst Rev journal filter when cochraneOnly is true', () => {
  assert.equal(buildPubMedQuery('low back pain', false), 'low back pain');
  assert.equal(
    buildPubMedQuery('low back pain', true),
    '(low back pain) AND "Cochrane Database Syst Rev"[Journal]'
  );
  assert.equal(buildPubMedQuery('', true), '"Cochrane Database Syst Rev"[Journal]');
});

test('buildPedroSearchUrl generates pre-filled official PEDro search URL', () => {
  assert.equal(
    buildPedroSearchUrl('knee osteoarthritis exercise'),
    'https://search.pedro.org.au/search?abstract_with_title=knee%20osteoarthritis%20exercise'
  );
  assert.equal(buildPedroSearchUrl(''), 'https://search.pedro.org.au/search');
});

test('reconstructOpenAlexAbstract restores ordered prose from inverted index', () => {
  const abstract = reconstructOpenAlexAbstract({
    Exercise: [0],
    reduces: [1],
    chronic: [2],
    'pain.': [3],
  });
  assert.equal(abstract, 'Exercise reduces chronic pain.');
});

test('parsePubMedXmlArticles extracts title, authors, journal, DOI, PMC OA PDF, and labeled abstract', () => {
  const sampleXml = `
    <PubmedArticleSet>
      <PubmedArticle>
        <MedlineCitation>
          <PMID>12345678</PMID>
          <Article>
            <Journal>
              <Title>Cochrane Database of Systematic Reviews</Title>
              <JournalIssue><PubDate><Year>2025</Year></PubDate></JournalIssue>
            </Journal>
            <ArticleTitle>Exercise therapy for chronic low back pain.</ArticleTitle>
            <Abstract>
              <AbstractText Label="BACKGROUND">Chronic low back pain is prevalent.</AbstractText>
              <AbstractText Label="CONCLUSIONS">Exercise improves pain and function.</AbstractText>
            </Abstract>
            <AuthorList>
              <Author><LastName>Silva</LastName><ForeName>Maria</ForeName></Author>
              <Author><LastName>Souza</LastName><ForeName>Joao</ForeName></Author>
            </AuthorList>
          </Article>
        </MedlineCitation>
        <PubmedData>
          <ArticleIdList>
            <ArticleId IdType="doi">10.1002/14651858.CD009790</ArticleId>
            <ArticleId IdType="pmc">PMC9876543</ArticleId>
          </ArticleIdList>
        </PubmedData>
      </PubmedArticle>
    </PubmedArticleSet>
  `;

  const parsed = parsePubMedXmlArticles(sampleXml, true);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].title, 'Exercise therapy for chronic low back pain.');
  assert.deepEqual(parsed[0].authors, ['Maria Silva', 'Joao Souza']);
  assert.equal(parsed[0].year, 2025);
  assert.equal(parsed[0].doi, '10.1002/14651858.CD009790');
  assert.equal(parsed[0].source, 'Cochrane');
  assert.equal(parsed[0].isOpenAccess, true);
  assert.ok(parsed[0].pdfUrl?.includes('PMC9876543'));
  assert.ok(parsed[0].abstract.includes('BACKGROUND: Chronic low back pain is prevalent.'));
});

test('dedupeScientificArticles merges cross-source DOI duplicates preserving OA PDF and richest abstract', () => {
  const pubmedItem: ScientificArticle = {
    id: 'pubmed:1',
    title: 'Rehabilitation after ACL reconstruction',
    authors: ['Ana Lima'],
    year: 2024,
    journal: 'JOSPT',
    doi: '10.1234/acl.2024',
    abstract: 'Detailed clinical abstract from PubMed covering 12-month follow up outcomes.',
    source: 'PubMed',
    isCochraneReview: false,
    isOpenAccess: false,
    pdfUrl: null,
    officialUrl: 'https://doi.org/10.1234/acl.2024',
  };

  const openAlexItem: ScientificArticle = {
    id: 'openalex:W1',
    title: 'Rehabilitation after ACL reconstruction',
    authors: ['Ana Lima'],
    year: 2024,
    journal: 'JOSPT',
    doi: '10.1234/acl.2024',
    abstract: 'Short abstract.',
    source: 'OpenAlex',
    isCochraneReview: false,
    isOpenAccess: true,
    pdfUrl: 'https://example.org/acl-2024.pdf',
    officialUrl: 'https://doi.org/10.1234/acl.2024',
  };

  const merged = dedupeScientificArticles([pubmedItem, openAlexItem]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].isOpenAccess, true);
  assert.equal(merged[0].pdfUrl, 'https://example.org/acl-2024.pdf');
  assert.ok(merged[0].abstract.includes('12-month follow up'));
  assert.equal(buildSafePdfFileName('Reabilitação Pós-LCA!', 2024), 'Reabilitacao_Pos-LCA_2024.pdf');
});
