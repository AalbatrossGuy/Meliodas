{
  description = "Meliodas browser for Linux";
  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  inputs.release = {
    url = "file+https://github.com/AalbatrossGuy/Meliodas/releases/latest/download/SHA256SUMS.txt";
    flake = false;
  };

  outputs = { nixpkgs, release, ... }:
    let
      system = "x86_64-linux";
      pkgs = nixpkgs.legacyPackages.${system};
      lines = pkgs.lib.splitString "\n" (builtins.readFile release.outPath);
      matches = map (builtins.match "([0-9a-f]{64}) +Meliodas-([0-9]+[.][0-9]+[.][0-9]+)-linux-x86_64[.]AppImage") lines;
      asset = pkgs.lib.lists.findSingle (m: m != null)
        (throw "Meliodas: no x86_64 AppImage in release manifest")
        (throw "Meliodas: ambiguous AppImage in release manifest") matches;
      pname = "meliodas";
      version = builtins.elemAt asset 1;
      src = pkgs.fetchurl {
        url = "https://github.com/AalbatrossGuy/Meliodas/releases/download/v${version}/Meliodas-${version}-linux-x86_64.AppImage";
        sha256 = builtins.head asset;
      };
      contents = pkgs.appimageTools.extract { inherit pname version src; };
    in {
      packages.${system} = rec {
        default = meliodas;
        meliodas = pkgs.appimageTools.wrapType2 {
          inherit pname version src;
          extraInstallCommands = ''
            install -Dm644 ${contents}/meliodas.desktop $out/share/applications/meliodas.desktop
            cp -r ${contents}/usr/share/icons $out/share/
          '';
          meta = {
            description = "Firefox-based browser with self-hosted sync support";
            homepage = "https://github.com/AalbatrossGuy/Meliodas";
            mainProgram = pname;
            platforms = [ system ];
            sourceProvenance = [ pkgs.lib.sourceTypes.binaryNativeCode ];
          };
        };
      };
    };
}
