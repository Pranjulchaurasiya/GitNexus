import Parser from 'tree-sitter';
import path from 'node:path';
import { SupportedLanguages } from 'gitnexus-shared';
import { getLanguageGrammar } from '../../../tree-sitter/parser-loader.js';
import { parseSourceSafe } from '../../../tree-sitter/safe-parse.js';
import type { DeclaredSourceDirectory } from '../../language-provider.js';
import { rustModuleDeclarations } from './cargo-module-files.js';

/** A `mod build;` declared by src/lib.rs or src/main.rs is owned by either
 * src/build.rs or src/build/mod.rs, and either can declare source under
 * src/build/. A package-root build.rs is a separate build-script crate with
 * another base. */
export const rustBuildModuleDirectory: DeclaredSourceDirectory = {
  directoryName: 'build',
  ownerFile(directory) {
    return /(?:^|\/)src\/build$/.test(directory) ? directory + '.rs' : undefined;
  },
  fileCandidates(source, { directory, readSource, exists }) {
    const parser = new Parser();
    parser.setLanguage(getLanguageGrammar(SupportedLanguages.Rust));
    const declarations = (text: string) => {
      const { rootNode } = parseSourceSafe(parser, text);
      return rootNode.hasError
        ? []
        : rustModuleDeclarations(rootNode).filter(
            (item) => item.owner === '' && !item.inline && item.path === undefined,
          );
    };
    const parent = path.posix.dirname(directory);
    const declared = ['lib.rs', 'main.rs'].some((root) => {
      const text = readSource(path.posix.join(parent, root));
      return text !== undefined && declarations(text).some((item) => item.name === 'build');
    });
    if (!declared) return [];
    const children = (text: string) =>
      declarations(text).map(({ name }) => [name + '.rs', name + '/mod.rs']);
    const moduleFile = path.posix.join(directory, 'mod.rs');
    const directoryForm = exists(moduleFile);
    // Both owners present is ambiguous (E0761); `source` is undefined when the
    // file-form owner is missing, unreadable or ignored, so test its presence.
    if (exists(directory + '.rs'))
      return directoryForm || source === undefined ? [] : children(source);
    if (!directoryForm) return [];
    const owner = readSource(moduleFile);
    return owner === undefined ? [] : [['mod.rs'], ...children(owner)];
  },
};
