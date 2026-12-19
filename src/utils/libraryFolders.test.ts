import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFlatFolderOptions,
  createLibraryFolder,
  deleteLibraryFolderCascade,
  getChildFolders,
  getDescendantFolderIds,
  getFolderBreadcrumb,
  isBookInFolderTree,
  renameLibraryFolder,
  type LibraryFolder,
} from './libraryFolders';

describe('Library folders & subfolders (Basic/Plus offline organization)', () => {
  it('creates root folders and nested subfolders and builds breadcrumbs', () => {
    const r1 = createLibraryFolder([], 'Tico e Teco', null, 100);
    assert.equal(r1.ok, true);
    if (!r1.ok) return;

    const r2 = createLibraryFolder(r1.folders, 'Aulas Semana 1', r1.folder.id, 200);
    assert.equal(r2.ok, true);
    if (!r2.ok) return;

    const r3 = createLibraryFolder(r2.folders, 'Revisão Final', r2.folder.id, 300);
    assert.equal(r3.ok, true);
    if (!r3.ok) return;

    const breadcrumb = getFolderBreadcrumb(r3.folders, r3.folder.id);
    assert.deepEqual(
      breadcrumb.map((f) => f.name),
      ['Tico e Teco', 'Aulas Semana 1', 'Revisão Final']
    );

    const options = buildFlatFolderOptions(r3.folders);
    assert.equal(options.length, 3);
    assert.equal(options[0].depth, 0);
    assert.equal(options[1].depth, 1);
    assert.equal(options[2].fullPath, 'Tico e Teco / Aulas Semana 1 / Revisão Final');
  });

  it('rejects empty or duplicate sibling folder names while allowing same name in different parents', () => {
    const r1 = createLibraryFolder([], 'Anatomia', null);
    assert.equal(r1.ok, true);
    if (!r1.ok) return;

    const dup = createLibraryFolder(r1.folders, 'anatomia', null);
    assert.equal(dup.ok, false);

    const empty = createLibraryFolder(r1.folders, '   ', null);
    assert.equal(empty.ok, false);

    const childSameName = createLibraryFolder(r1.folders, 'Anatomia', r1.folder.id);
    assert.equal(childSameName.ok, true);
  });

  it('renames a folder safely without breaking child links', () => {
    const r1 = createLibraryFolder([], 'Pasta Antiga', null);
    assert.equal(r1.ok, true);
    if (!r1.ok) return;

    const r2 = createLibraryFolder(r1.folders, 'Subpasta', r1.folder.id);
    assert.equal(r2.ok, true);
    if (!r2.ok) return;

    const renamed = renameLibraryFolder(r2.folders, r1.folder.id, 'Pasta Nova');
    assert.equal(renamed.ok, true);
    if (!renamed.ok) return;

    const children = getChildFolders(renamed.folders, r1.folder.id);
    assert.equal(children.length, 1);
    assert.equal(children[0].name, 'Subpasta');
  });

  it('cascades folder deletion and returns removed IDs so books return safely to Pasta Geral', () => {
    const r1 = createLibraryFolder([], 'Tico e Teco', null);
    assert.equal(r1.ok, true);
    if (!r1.ok) return;
    const r2 = createLibraryFolder(r1.folders, 'Sub 1', r1.folder.id);
    assert.equal(r2.ok, true);
    if (!r2.ok) return;
    const r3 = createLibraryFolder(r2.folders, 'Outra Pasta', null);
    assert.equal(r3.ok, true);
    if (!r3.ok) return;

    const { folders: remaining, removedFolderIds } = deleteLibraryFolderCascade(
      r3.folders,
      r1.folder.id
    );
    assert.equal(remaining.length, 1);
    assert.equal(remaining[0].name, 'Outra Pasta');
    assert.equal(removedFolderIds.has(r1.folder.id), true);
    assert.equal(removedFolderIds.has(r2.folder.id), true);
    assert.equal(removedFolderIds.has(r3.folder.id), false);

    // Simulating book preservation: books in removed folders move back to "" (Pasta Geral)
    const books = [
      { id: 'b1', folder: r2.folder.id },
      { id: 'b2', folder: r3.folder.id },
    ];
    const updatedBooks = books.map((b) =>
      removedFolderIds.has(b.folder) ? { ...b, folder: '' } : b
    );
    assert.equal(updatedBooks.length, 2);
    assert.equal(updatedBooks[0].folder, '');
    assert.equal(updatedBooks[1].folder, r3.folder.id);
  });

  it('matches books inside active folder or any nested subfolder', () => {
    const folders: LibraryFolder[] = [
      { id: 'f1', name: 'Root', parentId: null, createdAt: 1, updatedAt: 1 },
      { id: 'f2', name: 'Child', parentId: 'f1', createdAt: 2, updatedAt: 2 },
      { id: 'f3', name: 'Other', parentId: null, createdAt: 3, updatedAt: 3 },
    ];
    assert.equal(getDescendantFolderIds(folders, 'f1').size, 2);
    assert.equal(isBookInFolderTree('f2', 'f1', folders), true);
    assert.equal(isBookInFolderTree('f3', 'f1', folders), false);
    assert.equal(isBookInFolderTree('', null, folders), true);
  });
});
