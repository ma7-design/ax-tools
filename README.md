![AX TOOLS in black pixel letters on fuchsia pink](docs/ax-tools.png)

# Ax Tools

Scripts, panels and small web tools for graphic and editorial designers.

Created by MA7, to share with other designers. Code written with the help of AI assistants. The interfaces are in European Portuguese.

## Panels

| Tool | Application | What it does |
|---|---|---|
| [PreflightAx](preflightax) | InDesign, Illustrator | Checks bleed, resolution, colour, ink coverage, thin lines and small text, and fixes what it can |
| [Marginal Notes Ax](marginal-notes-ax) | InDesign | Turns footnotes into margin notes, and back again |
| [Margem Ax](margem-ax) | InDesign | Evens out the right edge of unjustified text and checks reading comfort |

## Scripts

| Script | Application | What it does |
|---|---|---|
| [SublinhadoInterrompido-Illustrator](scripts/illustrator) | Illustrator | Underline that opens around descenders |
| [SublinhadoInterrompido](scripts/indesign) | InDesign | The same underline, which follows the text as it reflows |
| [SublinhadoAoVivo](scripts/indesign) | InDesign | A panel to adjust underlines and see the result at once |
| [AspasSuspensas](scripts/indesign) | InDesign | Hangs opening quotation marks outside the text edge |

## Web tools

Download a file and open it in a browser.

| Tool | What it does |
|---|---|
| [Grelhas](web/grelhas.html) | Builds, measures and tests grids for books, posters and screens, with short lessons |
| [Oficina Modular](web/oficina-modular.html) | Makes images and alphabets from simple modular shapes and rules, and exports SVG |
| [PixelAx](web/pixelax.html) | Pixel drawing with riso inks and colour separations |
| [Kinetic type](web/kinetic-type.html) | Cut-out letters that fill a poster, move and react to sound |
| [Slit-scan lab](web/slit-scan.html) | Simulates a scanner: the image stretches while you move it |

## Install

The instructions are for macOS. Work on a copy of your document the first time you use a tool.

**PreflightAx** is an unsigned CEP extension. It needs version 2026 or later of InDesign or Illustrator.

1. Copy `com.verificador` to `~/Library/Application Support/Adobe/CEP/extensions/`
2. In Terminal, turn on Adobe's debug mode:
   ```bash
   for v in 11 12 13; do defaults write com.adobe.CSXS.$v PlayerDebugMode -string 1; done
   ```
3. Restart the application and look in **Window > Extensions**

Debug mode lets any unsigned extension run. Only install extensions you trust. If the Extensions menu is greyed out in Illustrator, run the `.jsx` file next to the panel from **File > Scripts > Other Script**.

**Marginal Notes Ax and Margem Ax** are UXP plugins for InDesign 2026 or later. Load the `panel` folder with Adobe's UXP Developer Tool.

**Scripts:** copy the `.jsx` file to the Scripts Panel folder in InDesign, or run it in Illustrator from **File > Scripts > Other Script**.

## Limits

PreflightAx follows general rules. Your printer has the final word on colour profile, bleed and ink limits.

## Credits

- **Slit-scan lab** was inspired by Scanner Distortion Lab and by [Scanner Studio Vu-Huu](https://studiovuhuu.com/scan)
- **Kinetic type** was inspired by an Instagram post by [zachalligraphy](https://www.instagram.com/zachalligraphy/) on kinetic, space-filling typographic posters

## Licence

[MIT](LICENSE), © 2027 MA7. You can use, change and share these tools, including in paid work, as long as you keep the copyright and licence notice.

Adobe, InDesign and Illustrator are trademarks of Adobe. This project is not affiliated with Adobe.

---

## Em português

Coleção de scripts, painéis e pequenas ferramentas para designers gráficos e editoriais, criada por MA7. As interfaces estão em português europeu. As referências que inspiraram algumas ferramentas estão em Credits. Podes usar, alterar e partilhar, desde que mantenhas o aviso de autoria e a licença. Experimenta sempre primeiro numa cópia do documento.
