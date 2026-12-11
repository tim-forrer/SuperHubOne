package com.dashboard;

import android.graphics.Bitmap;
import android.util.Xml;

import org.xmlpull.v1.XmlPullParser;
import org.xmlpull.v1.XmlPullParserException;

import java.io.ByteArrayInputStream;
import java.io.DataInputStream;
import java.io.File;
import java.io.IOException;
import java.net.URI;
import java.net.URISyntaxException;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.function.Function;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

/** Reads an EPUB's declared cover from the archive without extracting files or loading web content. */
final class EpubCover {
    private static final int MAX_XML_BYTES = 4 * 1024 * 1024;
    private static final int MAX_WRAPPER_IMAGE_ATTEMPTS = 8;

    private EpubCover() {}

    static Bitmap readImage(File source, int maxImageBytes, Function<byte[], Bitmap> decode) throws IOException {
        try (ZipFile book = new ZipFile(source)) {
            String opfPath = packagePath(book);
            if (opfPath == null) return null;
            XmlPullParser opf = parser(readEntry(book, opfPath, MAX_XML_BYTES));
            if (opf == null) return null;

            String markedCover = null;
            String legacyId = null;
            String legacyCover = null;
            String coverPage = null;
            for (int event = opf.next(); event != XmlPullParser.END_DOCUMENT; event = opf.next()) {
                if (event != XmlPullParser.START_TAG) continue;
                switch (opf.getName()) {
                    case "meta":
                        if ("cover".equals(opf.getAttributeValue(null, "name"))) {
                            legacyId = opf.getAttributeValue(null, "content");
                        }
                        break;
                    case "item":
                        String properties = opf.getAttributeValue(null, "properties");
                        String href = opf.getAttributeValue(null, "href");
                        if (properties != null && hasCoverProperty(properties)) markedCover = href;
                        if (legacyId != null && legacyId.equals(opf.getAttributeValue(null, "id"))) {
                            legacyCover = href;
                        }
                        break;
                    case "reference":
                        if ("cover".equals(opf.getAttributeValue(null, "type"))) {
                            coverPage = opf.getAttributeValue(null, "href");
                        }
                        break;
                    default:
                        break;
                }
            }
            Set<String> attemptedPaths = new HashSet<>();
            for (String href : new String[]{markedCover, legacyCover, coverPage}) {
                String path = resolvePath(opfPath, href);
                if (path == null || !attemptedPaths.add(path)) continue;
                try {
                    Bitmap image = readCoverResource(book, path, maxImageBytes, decode);
                    if (image != null) return image;
                } catch (XmlPullParserException e) {
                    // A malformed cover wrapper can still have a valid alternate cover.
                }
            }
            return null;
        } catch (XmlPullParserException e) {
            throw new IOException("Invalid EPUB metadata", e);
        }
    }

    private static boolean hasCoverProperty(String properties) {
        for (String property : properties.trim().split("\\s+")) {
            if ("cover-image".equals(property)) return true;
        }
        return false;
    }

    private static String packagePath(ZipFile book) throws IOException, XmlPullParserException {
        XmlPullParser container = parser(readEntry(book, "META-INF/container.xml", MAX_XML_BYTES));
        if (container == null) return null;
        for (int event = container.next(); event != XmlPullParser.END_DOCUMENT; event = container.next()) {
            if (event == XmlPullParser.START_TAG && "rootfile".equals(container.getName())) {
                String rawPath = container.getAttributeValue(null, "full-path");
                String path = resolvePath("", rawPath);
                if (fileEntry(book, path) != null) return path;
                // Some older EPUBs declare a literal ZIP name, including unescaped spaces.
                if (!isRelativeArchivePath(rawPath)) continue;
                if (fileEntry(book, rawPath) != null) return rawPath;
            }
        }
        return null;
    }

    private static Bitmap readCoverResource(ZipFile book, String path, int maxImageBytes,
                                           Function<byte[], Bitmap> decode)
            throws IOException, XmlPullParserException {
        String lowerPath = path.toLowerCase(Locale.ROOT);
        if (!lowerPath.endsWith(".xhtml") && !lowerPath.endsWith(".html") &&
                !lowerPath.endsWith(".htm") && !lowerPath.endsWith(".svg")) {
            return decodeCoverEntry(book, path, maxImageBytes, decode);
        }

        // An EPUB 2 cover page often wraps a raster image in XHTML or SVG.
        XmlPullParser cover = parser(readEntry(book, path, MAX_XML_BYTES));
        if (cover == null) return null;
        int remainingImages = MAX_WRAPPER_IMAGE_ATTEMPTS;
        for (int event = cover.next(); event != XmlPullParser.END_DOCUMENT; event = cover.next()) {
            if (event != XmlPullParser.START_TAG) continue;
            String href;
            if ("img".equals(cover.getName())) {
                href = cover.getAttributeValue(null, "src");
            } else if ("image".equals(cover.getName())) {
                href = cover.getAttributeValue(null, "href");
                if (href == null) {
                    href = cover.getAttributeValue("http://www.w3.org/1999/xlink", "href");
                }
            } else {
                continue;
            }
            String imagePath = resolvePath(path, href);
            if (imagePath == null) continue;
            if (remainingImages-- == 0) return null;
            Bitmap image = decodeCoverEntry(book, imagePath, maxImageBytes, decode);
            if (image != null) return image;
        }
        return null;
    }

    private static Bitmap decodeCoverEntry(ZipFile book, String path, int maxImageBytes,
                                           Function<byte[], Bitmap> decode) throws IOException {
        byte[] image = readEntry(book, path, maxImageBytes);
        return image == null ? null : decode.apply(image);
    }

    private static String resolvePath(String base, String href) {
        if (href == null || href.isEmpty()) return null;
        try {
            URI reference = new URI(href);
            if (reference.isAbsolute() || reference.getRawAuthority() != null) return null;
            // The archive entry name is a decoded ZIP path. Only the href is URL encoded.
            URI root = new URI(null, null, "/" + base, null);
            String resolved = root.resolve(reference).normalize().getPath();
            if (resolved == null || !resolved.startsWith("/")) return null;
            String path = resolved.substring(1);
            return isRelativeArchivePath(path) ? path : null;
        } catch (URISyntaxException e) {
            return null;
        }
    }

    private static boolean isRelativeArchivePath(String path) {
        if (path == null || path.indexOf('\\') >= 0 || path.indexOf(':') >= 0) return false;
        for (String part : path.split("/", -1)) {
            if (part.isEmpty() || ".".equals(part) || "..".equals(part)) return false;
        }
        return true;
    }

    private static XmlPullParser parser(byte[] xml) throws XmlPullParserException {
        if (xml == null) return null;
        XmlPullParser parser = Xml.newPullParser();
        parser.setFeature(XmlPullParser.FEATURE_PROCESS_NAMESPACES, true);
        parser.setFeature(XmlPullParser.FEATURE_PROCESS_DOCDECL, false);
        parser.setInput(new ByteArrayInputStream(xml), null);
        return parser;
    }

    private static ZipEntry fileEntry(ZipFile book, String path) {
        if (path == null) return null;
        ZipEntry entry = book.getEntry(path);
        return entry != null && !entry.isDirectory() ? entry : null;
    }

    private static byte[] readEntry(ZipFile book, String path, int limit) throws IOException {
        ZipEntry entry = fileEntry(book, path);
        if (entry == null || entry.getSize() <= 0 || entry.getSize() > limit) return null;
        byte[] bytes = new byte[(int) entry.getSize()];
        try (DataInputStream stream = new DataInputStream(book.getInputStream(entry))) {
            stream.readFully(bytes);
            return stream.read() == -1 ? bytes : null;
        }
    }
}
