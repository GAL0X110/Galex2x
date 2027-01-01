#!/bin/bash
set -eu
cd "$(dirname "$0")"
SDK=${SDK:-../../sdk}
B=$SDK/android-14
J=$SDK/android-34/android.jar
D=out
mkdir -p $D/{web,res/drawable,classes}
echo "2d623bf27e72c75362d83c09607cd452d0d2ecb670db5d0a9a15661560e7b3cd  $SDK/ext.zip"|sha256sum -c -
unzip -qo "$SDK/ext.zip" 'lib/*.wasm' 'lib/pdf/standard_fonts/*' 'assets/fonts/*' 'icons/*' -d $D/web
unzip -p "$SDK/ext.zip" icons/icon128.png >$D/res/drawable/icon.png
cp -r ../{assets,lib,player.*,boot.js,i18n.js,LICENSE,THIRD-PARTY.txt} $D/web/
python3 adapt.py
java -jar "$SDK/ecj.jar" -1.8 -proc:none -bootclasspath "$J:$B/core-lambda-stubs.jar" -d $D/classes Player.java
"$B/d8" --min-api 26 --lib "$J" --output $D $(find $D/classes -name '*.class')
"$B/aapt" package -f -M AndroidManifest.xml -S $D/res -A $D/web -I "$J" -F $D/raw.apk
(cd $D && zip -q raw.apk classes.dex)
"$B/zipalign" -f 4 $D/raw.apk $D/aligned.apk
if [ ! -f "$SDK/test.p12" ]; then
umask 077
openssl rand -hex 24 >"$SDK/pass"
keytool -genkeypair -keystore "$SDK/test.p12" -storepass:file "$SDK/pass" -alias test -keyalg RSA -keysize 3072 -validity 3650 -dname 'CN=Galex2x Android Test'
fi
"$B/apksigner" sign --ks "$SDK/test.p12" --ks-pass file:"$SDK/pass" --out $D/Galex2x-0.4.2-mobile.3.apk $D/aligned.apk
"$B/apksigner" verify --verbose --print-certs $D/Galex2x-0.4.2-mobile.3.apk
